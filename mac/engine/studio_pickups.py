"""User-selected additional shots. No edits, replacements or implicit paid retries.

The source of truth is the submitted job plus its original per-shot direction,
not a currently selected layout in a browser. Only pickupStart submits generation.
"""
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from starlette.responses import FileResponse
import base64
import hashlib
import json
import math
import re
import secrets
import sqlite3
import subprocess
import tempfile
import time

import studio_media as media
from studio_episode_run import next_ordinal, same_cuts, wan_master
from studio_pipeline import estimate, submit, video_settings
from studio_rescue import label_new
from studio_production import Rejected, check_disk, folder, project, require, upload, wait_result

GROUP = re.compile(r'E([1-9]\d*-[1-9]\d*)-S(\d{2,4})-(30s|V2-45s|45s)-G(\d{2,4})', re.ASCII)
JOB = re.compile(r'[a-zA-Z0-9_-]{1,128}', re.ASCII)
MAX_ITEMS = 100


def _number(n):
    return type(n) in (int, float) and math.isfinite(n)


def _episode(body):
    ep = body.get('episode')
    require(isinstance(ep, str) and re.fullmatch(r'[1-9]\d*-[1-9]\d*', ep, re.ASCII), '회차를 선택하세요.')
    return ep


def _limit(body):
    limit = body.get('limit', 30)
    require(type(limit) is int and limit in (30, 45), '30초 또는 45초 버전을 선택하세요.')
    return limit


def _table(db, name):
    return db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone()


def _sources(runner, ep, limit=30):
    """Only local files. Earlier Wan reviews are playable but never production inputs."""
    if not runner.ledger.path.is_file() or not runner.output:
        return {}
    model = video_settings(limit)['model']
    root = runner.output.resolve()
    out, newest = {}, {}
    with runner.ledger.connect() as db:
        if not _table(db, 'studio_review'):
            return out
        logical = dict(db.execute('SELECT attempt_gid,logical_gid FROM studio_attempts')) if _table(db,'studio_attempts') else {}
        rows = db.execute("""SELECT j.gid,j.job,j.result,j.shots,r.plan FROM jobs j
                             JOIN studio_review r USING(gid) WHERE j.gid LIKE ? AND j.job IS NOT NULL
                             ORDER BY j.gid""", (f'E{ep}-S%-{limit}s-G%',))
        for row in rows:
            gid, job = logical.get(row['gid'],row['gid']), row['job']
            match = GROUP.fullmatch(gid)
            if not (match and match[1] == ep and match[3].endswith(f'{limit}s') and JOB.fullmatch(job)):
                continue
            scene, group = int(match[2]), int(match[4])
            legacy = match[3] == '45s'
            plan = json.loads(row['plan'] or '{}')
            checked = plan.get('individual') or plan.get('splitReview') or {}
            if (not plan.get('shots') or plan.get('id') != gid or plan.get('heldJob', job) != job
                    or plan.get('model', model) != model or plan.get('limit', limit) != limit
                    or plan.get('scope',runner.scope)!=runner.scope or checked.get('scope',runner.scope)!=runner.scope):
                continue
            result = json.loads(row['result'] or '{}')
            path = root / '검토용 원본' / (job+'.mp4')
            if match[3] == 'V2-45s' and not (
                    wan_master(plan, gid, runner.scope) and plan['shots'] == json.loads(row['shots'])
                    and result.get('generated') is True and result.get('original') == str(path)
                    and re.fullmatch('[a-f0-9]{64}', result.get('sha256') or '')):
                continue
            if result.get('original'):
                path = root / result['original']
            if legacy and not path.is_file() and checked.get('job') == job:
                directory = root / f'{ep}_45s_검수대기'
                sha = checked.get('sha') or ''
                if re.fullmatch('[a-f0-9]{64}', sha):
                    directory /= f'{gid}_{sha[:12]}'
                elif checked.get('manual') and plan.get('corrected'):
                    directory /= f'S{scene:02d}_G{group:02d}_검수용'
                else:
                    continue
                path = directory / f'E{ep}_S{scene:02d}_45s_G{group:02d}_원본.mp4'
            if not (path.is_file() and not path.is_symlink() and path.suffix.lower() == '.mp4'
                    and path.resolve().is_relative_to(root)):
                continue
            # Rows come in version order: the original, then R01 (second version), R02 and so on.
            # The first one with a file is the film. Later ones are its versions.
            first = out.get(gid)
            version = int(row['gid'].partition('-R')[2] or 0)+1 if first else 1
            made = dict(id=row['gid'] if first else gid, job=job, scene=scene, group=group, plan=plan, limit=limit, legacy=legacy,
                        path=path.resolve(), sha=result.get('sha256') or checked.get('sha'), film=gid, version=version)
            if first and (same_cuts(plan['shots'],first['plan']['shots']) or same_cuts(first['plan']['shots'],plan['shots'])):
                made['grid'] = first['plan']['shots']   # Same footage plan: keep the first version's shot numbers.
            out[made['id']] = made
            newest.setdefault(gid,[]).append(made)
    for gid,versions in newest.items():
        out[gid]['newest'] = versions[-1]               # Whole-scene remakes start from the latest plan.
    # The same scene made again exactly as submitted.
    for take in _pickups(runner,ep,limit):
        base = out.get(take['source'])
        path = root/'추가 샷'/f"{take['id']}_{take['job']}.mp4"
        if take['num']==0 and take['status']=='done' and base and not base['legacy'] and path.is_file():
            number = int(take['id'].rpartition('-ALT')[2])
            base = [v for v in newest[base['id']] if v['version']<number][-1]
            plan = base['plan'] if base['plan'].get('finalPrompt') else dict(base['plan'],prompt=take['prompt'])
            out[take['id']] = {**{k:v for k,v in base.items() if k!='newest'},'id':take['id'],'job':take['job'],
                               'path':path.resolve(),'sha':None,'plan':plan,'version':number}
    return out


def _pickups(runner, ep, limit=30):
    if not runner.ledger.path.is_file() or not runner.output:
        return []
    with runner.ledger.connect() as db:
        if not _table(db, 'studio_pickups'):
            return []
        version = 'V2-45s' if limit == 45 else '30s'
        rows = db.execute("""SELECT id,job,source,num,status,cost,prompt,start,end FROM studio_pickups
                             WHERE episode=? AND source LIKE ? ORDER BY rowid""", (ep, f'E{ep}-S%-{version}-G%'))
        result = [dict(row) for row in rows]
        if not runner.state['busy']:
            for line in result:
                if line['status'] in ('working','waiting'):
                    line.update(status='failed',error='기존 결과만 다시 가져올 수 있습니다.' if line['job']
                                else '제출 여부 확인 전 중복 생성을 차단했습니다.')
        return result


def _clips(runner, ep, limit=30):
    """Finished extra takes that are on this computer, by take ID."""
    if not runner.output:
        return {}
    root = runner.output / '추가 샷'
    return {p['id']:dict(id=p['id'],job=p['job'],source=p['source'],num=p['num'],path=root/f"{p['id']}_{p['job']}.mp4",
                         sha=None,legacy=False,start=0.,end=(p['end'] or 0)-(p['start'] or 0))
            for p in _pickups(runner,ep,limit)
            if p['num'] and p['status']=='done' and p['job'] and (root/f"{p['id']}_{p['job']}.mp4").is_file()}


def _picks(runner, ep, limit=30):
    """The version and take the user chose for each scripted shot. No row means the first version."""
    if not runner.ledger.path.is_file():
        return []
    with runner.ledger.connect() as db:
        if not _table(db, 'studio_takes'):
            return []
        version = 'V2-45s' if limit == 45 else '30s'
        return [dict(r) for r in db.execute("""SELECT film,shot,source,job,num,take,start,end FROM studio_takes
                                               WHERE film LIKE ?""", (f'E{ep}-S%-{version}-G%',))]


def _resolve(item, sources, clips):
    """Check one requested piece of footage and return its file and range."""
    require(isinstance(item,dict), '샷 정보를 확인하세요.')
    source, num, take = sources.get(item.get('id')), item.get('num'), item.get('take') or ''
    require(source and not source['legacy'] and item.get('job')==source['job'], '원본이 바뀌었습니다. 영상 목록을 다시 여세요.')
    shots = _shots(source)
    require(type(num) is int and 1<=num<=len(shots) and item.get('film')==source['film']
            and item.get('shot')==shots[num-1]['planNum'], '원본과 샷 번호를 확인하세요.')
    clip = source
    start, end = shots[num-1]['start'], shots[num-1]['end']
    if take:
        clip = clips.get(take)
        require(clip and (clip['source'],clip['num'])==(source['id'],num), '이 샷의 완료된 테이크를 선택하세요.')
        start, end = 0, clip['end']
    length = _timeline(clip)[0][-1]
    a, b = item.get('start'), item.get('end')
    start, end = start if a is None else a, min(end,length) if b is None else b
    require(_number(start) and _number(end) and 0<=start and end<=length+.05 and end-start>=.05,
            '사용할 구간은 영상 안에서 0.05초 이상으로 지정하세요.')
    return source, dict(clip,start=start,end=end)


def _cut(sources, clips, picks):
    """Footage now in the cut: film ID to [(scripted shot, source ID, shot number, clip)] in story order."""
    films = {}
    for s in sources.values():
        if s['version']==1 and not s['legacy']:
            films[s['id']] = {x['planNum']:(x['planNum'],s['id'],x['num'],dict(s,start=x['start'],end=x['end'])) for x in _shots(s)}
    for r in picks:
        rows = films.get(r['film'])
        if rows is None:
            continue
        if not r['source']:
            rows.pop(r['shot'],None)
            continue
        try:
            source, clip = _resolve(dict(r,id=r['source']),sources,clips)
        except ValueError:                # The file is gone or was replaced. Show the first version again.
            continue
        rows[r['shot']] = (r['shot'],source['id'],r['num'],clip)
    return {film:[rows[n] for n in sorted(rows)] for film,rows in films.items()}


def _pick(runner, body):
    """Remember what to use for each shot. Files are never changed."""
    ep, limit, items = _episode(body), _limit(body), body.get('items')
    require(isinstance(items,list) and 1<=len(items)<=300, '사용할 샷을 확인하세요.')
    sources, clips, rows = _sources(runner,ep,limit), _clips(runner,ep,limit), []
    for item in items:
        if isinstance(item,dict) and item.get('id')=='':
            # A whole version was chosen, and this shot is not separate in it.
            film = sources.get(item.get('film'))
            require(film and film['version']==1 and type(item.get('shot')) is int, '원본과 샷 번호를 확인하세요.')
            rows.append((film['id'],item['shot'],'','',0,'',None,None,time.time_ns()))
            continue
        source, clip = _resolve(item,sources,clips)
        rows.append((source['film'],item['shot'],source['id'],source['job'],item['num'],item.get('take') or '',
                     clip['start'],clip['end'],time.time_ns()))
    with runner.ledger.connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS studio_takes(film TEXT, shot INTEGER, source TEXT NOT NULL, job TEXT NOT NULL,
                      num INTEGER NOT NULL, take TEXT NOT NULL, start REAL, end REAL, updated INTEGER, PRIMARY KEY(film,shot))""")
        db.executemany('INSERT OR REPLACE INTO studio_takes VALUES(?,?,?,?,?,?,?,?,?)',rows)
    return dict(picks=_picks(runner,ep,limit))


@lru_cache(maxsize=128)
def _scan(path, size, modified):
    """Decode scene scores, preserving timestamps and variable frame rates."""
    meta = media._probe(path)
    raw = media._run('ffmpeg', '-v', 'error', '-xerror', '-threads', '3', '-filter_threads', '1',
                     *media._INPUT, path, '-map', '0:v:0', '-vf',
                     "scale=192:108:flags=fast_bilinear,format=rgb24,select='gte(scene,0)',"
                     "metadata=mode=print:key=lavfi.scene_score:file=-", '-an', '-f', 'null', '-')
    data = [(float(t), float(score)) for t, score in re.findall(
        r'pts_time:([\d.eE+-]+)\s+lavfi\.scene_score=([\d.eE+-]+)', raw)]
    require(data and (not meta['frames'] or meta['frames'] == len(data)),
            '원본의 프레임 정보를 읽을 수 없습니다.')
    times = [t-data[0][0] for t,_ in data] + [meta['duration']]
    require(all(a < b for a,b in zip(times, times[1:])), '원본 재생 시간을 확인하세요.')
    cuts = [0]
    for i, (_, score) in enumerate(data):
        if score >= .20 and times[i]-times[cuts[-1]] >= .15 and times[-1]-times[i] >= .15:
            cuts.append(i)
    return times, cuts+[len(data)]


def _timeline(source):
    stat = source['path'].stat()
    return _scan(source['path'], stat.st_size, stat.st_mtime_ns)


def _align(edges, plan):
    """Align monotonically, attaching extra cuts to the nearest scripted beat."""
    actual = len(edges)-1
    if actual==len(plan):
        return plan
    # Match time boundaries as a sequence. A delayed cut cannot erase the
    # preceding action when a neighboring shot has a longer overlap.
    costs = {0:(0.,[0])}
    for i in range(1,actual):
        nxt = {}
        for j in range(len(plan)):
            choices = []
            for k in ((j-1,j) if actual>len(plan) else range(j)):
                if k not in costs:
                    continue
                score, path = costs[k]
                delta = 0 if k==j else abs(edges[i]-plan[j]['start'])
                choices.append((score+delta,path+[j]))
            if choices:
                nxt[j] = min(choices)
        costs=nxt
    indices = costs[len(plan)-1][1] if actual>=len(plan) else min(costs.values())[1]
    return [plan[i] for i in indices]


def _shots(source):
    """One row per scripted shot. Extra cuts the model added stay inside the shot they belong to."""
    times, cuts = _timeline(source)
    edges = [times[i] for i in cuts]
    own = _align(edges,source['plan']['shots'])
    plan = _align(edges,source['grid']) if source.get('grid') else own
    rows = []
    for planned, mine, left, right in zip(plan, own, cuts, cuts[1:]):
        start, end = round(times[left],6), round(times[right],6)
        if rows and rows[-1]['planNum']==planned['num']:
            rows[-1].update(end=end,seconds=round(end-rows[-1]['start'],6))
            if mine['num'] not in rows[-1]['own']:
                rows[-1]['own'].append(mine['num'])
        else:
            rows.append(dict(num=len(rows)+1,planNum=planned['num'],start=start,end=end,seconds=round(end-start,6),own=[mine['num']]))
    return rows


def _video(source):
    if source['legacy']:
        # These files have no selectable shots. Probe the stream without
        # re-decoding the entire previous season for scene detection.
        meta = media._probe(source['path'])
        return dict(id=source['id'], job=source['job'], scene=source['scene'], group=source['group'],
                    legacy=True, duration=meta['duration'], shots=[],
                    fps=round(meta.get('frames',0)/meta['duration'],4))
    # Align extra generated cuts to their nearest planned neighbors. Never drop
    # actual footage when planned and observed cut counts differ.
    times, _ = _timeline(source)
    return dict(id=source['id'], job=source['job'], scene=source['scene'], group=source['group'], legacy=False,
                film=source['film'], version=source['version'],
                duration=times[-1], fps=round((len(times)-1)/times[-1],4), shots=_shots(source))


def _catalog(runner, ep, limit=30):
    sources = _sources(runner, ep, limit)
    videos, unavailable = [], []
    with ThreadPoolExecutor(max_workers=3) as pool:
        tasks = [(s,pool.submit(_video,s)) for s in sources.values()]
        for source,task in tasks:
            try:
                videos.append(task.result())
            except (ValueError, OSError, RuntimeError, subprocess.SubprocessError):
                unavailable.append(source['id'])
    require(not unavailable or videos, '이 PC에서 원본을 읽을 수 없습니다. 파일과 FFmpeg를 확인하세요.')
    return dict(limit=limit, model=video_settings(limit)['model'], videos=videos,
                pickups=_pickups(runner, ep, limit), picks=_picks(runner, ep, limit), unavailable=unavailable)


def _frame(source, index):
    # Decode to a pipe; frames never become files in the user's workspace.
    proc = subprocess.run(['ffmpeg', '-v', 'error', '-xerror', '-threads', '3', *media._INPUT, source['path'],
                           '-map', '0:v:0', '-vf', f'select=eq(n\\,{index})', '-frames:v', '1',
                           '-an', '-vcodec', 'png', '-f', 'image2pipe', '-'], stdin=subprocess.DEVNULL,
                          capture_output=True, timeout=90, creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    require(proc.returncode == 0 and proc.stdout.startswith(b'\x89PNG\r\n\x1a\n'), '연결 프레임을 추출하지 못했습니다.')
    return proc.stdout


def _interval(source, shot, item, sources):
    """Treat each boundary as the first frame of the shot to its right."""
    times, _ = _timeline(source)
    a, b = item.get('start',shot['start']), item.get('end',shot['end'])
    limit = source['limit']
    require(_number(a) and _number(b) and 0 <= a < b <= times[-1]+.001 and .05 <= b-a <= limit+.001,
            f'선택 구간은 영상 안에서 0.05~{limit}초로 지정하세요.')
    lo, hi = (min(range(len(times)),key=lambda i: abs(times[i]-x)) for x in (a,b))
    require(lo < hi, '선택 구간에 영상 프레임이 없습니다.')
    neighbors = {x['group']:x for x in sources.values()
                 if x['scene']==source['scene'] and x['limit']==limit and not x['legacy'] and x.get('version',1)==1}
    refs = []
    if lo > 0:
        refs.append(('previous',source['id'],lo-1))
    elif (prev := neighbors.get(source['group']-1)):
        refs.append(('previous',prev['id'],len(_timeline(prev)[0])-2))
    if hi < len(times)-1:
        refs.append(('next',source['id'],hi))
    elif (nxt := neighbors.get(source['group']+1)):
        refs.append(('next',nxt['id'],0))
    if not refs:
        refs = [('first',source['id'],lo), ('last',source['id'],hi-1)]
    return times[lo], times[hi], refs


def _nearest(times, t):
    return min(range(len(times)),key=lambda i:abs(times[i]-t))


def _beside(refs, source, shot, sources, cut):
    """Join the footage in the cut next door. It may come from another version or a later take."""
    out, before = [], None
    for role,gid,index in refs:
        if role in ('previous','next'):
            rows = cut[sources[gid]['film']]
            if gid==source['id']:
                rows = [r for r in rows if (r[0]<shot['planNum'] if role=='previous' else r[0]>shot['planNum'])]
            near = rows[-1 if role=='previous' else 0] if rows else None
            if near and role=='previous':
                before = (sources[gid]['film'],*near[:3])
            if near and near[3]['id']!=gid:
                clip = near[3]
                times = _timeline(clip)[0]
                gid = clip['id']
                index = (max(0,_nearest(times,clip['end'])-1) if role=='previous'
                         else min(len(times)-2,_nearest(times,clip['start'])))
        out.append((role,gid,index))
    return out, before


def _duration_range(hf, limit=30):
    model_id = video_settings(limit)['model']
    model = hf.call('models_get',dict(model_id=model_id))
    roles = {r for m in model.get('medias',[]) for r in m.get('roles',[])}
    params = {p['name']:p for p in model.get('parameters',[])}
    duration = model.get('duration_range') or params.get('duration',{})
    require(model.get('id')==model_id and '16:9' in model.get('aspect_ratios',[])
            and 'image_references' in roles and 'generate' in params.get('mode',{}).get('options',[])
            and '720p' in model.get('tags',[]) and 'sound' in model.get('tags',[])
            and _number(duration.get('min')) and _number(duration.get('max'))
            and 0 < duration['min'] <= duration['max'],
            f'{model_id}의 생성 조건을 확인할 수 없습니다.')
    return max(2 if limit == 45 else 4, math.ceil(duration['min'])), min(limit, math.floor(duration['max']))


_FRAME_LABELS = {
    'previous': 'Final frame of preceding shot. Inherit its screen direction, lighting and prop contacts.',
    'next': 'First frame of following shot. Land with a compatible eyeline, body pose and prop positions.',
    'first': 'Opening composition. Keep these identities, positions and light direction.',
    'last': 'Closing composition. Match this blocking, eyeline and prop state.'
}


def _action(original, num, length=None):
    # Extract only the selected shot and CONTINUE blocks, never neighboring lines.
    parts = re.split(r'(?im)^(?=\s*(?:CUT\s+\d+\s*\[|[\d.]+\s*[-–—~]\s*[\d.]+\s*s\s*[-–—:]))', original)
    selected = []
    cut_ids = {int(n) for n in re.findall(rf'(?m)^P(\d+) · SH0*{num} · ', original)}
    for part in parts[1:]:
        header, _, body = part.strip().partition('\n')
        match = re.search(r'(?:\bSHOT|^CUT)\s+0*(\d+)\b',header,re.I)
        numbers = cut_ids if header.startswith('CUT') and cut_ids else {num}
        if match and int(match[1]) in numbers:
            body = re.split(r'(?m)^(?:AUDIO|STYLE|POSITIVE LOCKS|PREVIS|MOTION CHECKS|스타일·음향|소리와 연기|음성·연기)\b',body)[0]
            timing = re.match(r'CUT\s+\d+\s*\[([\d.]+)[–—-]([\d.]+)초\]',header)
            if timing and length:
                # Cues inside a Korean CUT are absolute offsets into its group.
                start, end = map(float,timing.groups())
                def relative(m):
                    offset = max(0., float(m[1])-start)
                    return f'{min(length,offset*length/(end-start)):.3f}'
                if start < end:
                    body = re.sub(r'(?<=[\[–—-])(\d+(?:\.\d+)?)(?=[–—-]|초\])',relative,body)
            heading = '' if header.startswith('CUT') else header.partition(' · ')[2]
            selected.append((heading+'\n'+body).strip())
    if not selected:
        selected = [line for line in original.splitlines() if re.match(rf'^SH0*{num}\s*\|',line)]
    return '\n'.join(selected)


def _prompt(source, shot, item, seconds, length, roles):
    plan = source['plan']
    original = plan.get('prompt','')
    # Directions come from this version's own plan. Its shot numbers can differ from the shown ones.
    own = shot.get('own') or [shot['planNum']]
    here = '0*(?:'+'|'.join(map(str,own))+')'
    action = '\n'.join(filter(None,(_action(original,n,length) for n in own)))
    note, custom = item.get('note',''), item.get('prompt','')
    acting = re.search(r'(?m)^SCENE TASK / ([^\n]+)',original) or re.search(r'(?m)^ACTING TASK\s*\n([^\n]+)',original)
    direction = [r.split(' — ',1)[-1] for r in original.splitlines()
                 if re.match(rf"^P\d+ · SH{here} · ",r)]
    acting_text = '\n'.join(([acting[1]] if acting else []) + direction)
    acting_text = f'ACTING TASK\n{acting_text}\n\n' if acting_text else ''
    require(isinstance(note,str) and len(note)<=1000 and isinstance(custom,str) and len(custom)<=16000,
            '메모는 1,000자, 프롬프트는 16,000자 이내로 작성하세요.')
    require(action or note.strip() or custom.strip(),'이 구간에 필요한 행동을 메모에 적어 주세요.')
    context = re.search(r'(?m)^SCENE CONTEXT\s*\n([^\n]+)',original)
    context = context[1] if context else f"Scene {source['scene']}, shot {shot['planNum']}."
    labels = [f'@IMAGE{i+1} = {_FRAME_LABELS[r]}' for i,r in enumerate(roles)]
    tracks = []
    # Keep reusable identity and location references; do not attach group
    # storyboards, videos of other actions, or voices of silent cast members.
    descriptions = dict(re.findall(r'(?m)^@(IMAGE\d+|AUDIO\d+)\s*=\s*([^\n]+)',original))
    max_images, max_audio = (50, 10) if source['limit']==45 else (20, 5)
    # Sheets of people who are not in this shot invite the model to add them.
    rows = re.findall(rf"(?m)^P\d+ · SH{here} · ([^\n—]*)",original)
    faces = set(plan.get('characterTags') or [])
    tags = {}
    images, audio = 0, 0
    for kind in ('image','audio'):
        media_ids = [ref for ref in plan.get('mediaIds',[]) if ref.get('role')==kind]
        for i, ref in enumerate(media_ids,1):
            desc = descriptions.get(kind.upper()+str(i),'')
            if not desc or not ref.get('value'):
                continue
            if kind=='image':
                if '프리비즈' in desc or 'storyboard' in desc.lower() or images+len(roles)>=max_images:
                    continue
                if rows and f'@IMAGE{i}' in faces and re.split(r'[\s(]',desc.strip())[0] not in ' '.join(rows):
                    continue
                images += 1
                tag = f'@IMAGE{images+len(roles)}'
            else:
                who = re.split(r'\s*(?:\(|—|·|(?:전용 )?음색|_v\d+\.)',desc)[0].strip()
                speaks = re.search(r'(?im)^(?:Spoken once by|Voice of|대사 ·)\s+[^:“\n]*'
                                   +re.escape(who)+r'(?=[:\s/(,])',action)
                if not (speaks or re.search(rf'@AUDIO{i}\b',action)) or audio>=max_audio:
                    continue
                audio += 1
                tag = f'@AUDIO{audio}'
            tags[f'@{kind.upper()}{i}'] = tag
            labels.append(f'{tag} = {desc}')
            tracks.append(ref)
    # Adjacent frames now own the first slots. Unattached storyboard, source
    # video and silent-cast tags must not point to unrelated references.
    def retag(text):
        return re.sub(r'@(?:IMAGE|VIDEO|AUDIO)\d+', lambda m:tags.get(m[0],''), text)
    action, acting_text, context = map(retag,(action,acting_text,context))
    line = '\n'.join(labels)
    hold = (f'Hold the resulting pose with natural breathing for the remaining {seconds-length:.2f}s. '
            'Do not repeat the line or gesture.') if seconds-length>.01 else ''
    prompt = custom.strip() or (
        f"SCENE CONTEXT\n{context}\n\nACTIVE REFERENCES\n{line}\n\n"
        f"FIRST FRAME / BLOCKING\nEnter the action already on its established axis. Keep fixed landmarks, hands and props consistent. "
        "Use adjacent frames as continuity references only. Never display a multicamera layout or dissolve between still images.\n\n"
        f"FORMAT MODE\nOne continuous live-action shot, {seconds}s, 16:9. Real-time movement.\n\n"
        f"{acting_text}ACTION\n0.00–{length:.2f}s\n{action}\n" + (f"Director's note: {note.strip()}\n" if note.strip() else '') +
        f"{hold}\n\nAUDIO\nSpeak only the specified lines once, in the original language. Use scene sound without music.\n\n"
        "POSITIVE LOCKS\nComplete each contact, transfer, and release on screen. Keep the same cast, wardrobe, prop ownership and natural eyelines.")
    require(len(prompt)<=16000,'추가 샷 프롬프트를 16,000자 이내로 줄여 주세요.')
    return prompt, tracks


def _budget(runner, ep, total, limit=30):
    cap = runner.credit_caps.get((ep,limit))
    require(cap is None or total<=cap, '남은 크레딧 상한을 초과합니다.')


def _quote(runner, body):
    ep = _episode(body)
    limit = _limit(body)
    settings = video_settings(limit)
    items = body.get('items')
    require(isinstance(items,list) and 1<=len(items)<=MAX_ITEMS, '추가로 제작할 샷을 1~100개 선택하세요.')
    with runner.lock:
        require(not runner.state['busy'], '진행 중인 작업이 끝나면 견적을 확인하세요.')
        require(runner.output and runner.scope, '이 PC에서 프로젝트와 영상 폴더를 먼저 설정하세요.')
    sources = _sources(runner,ep,limit)
    ordered = []
    locked = _locked(runner,ep,limit)
    seen = set()
    # Build the same list shown in the browser. Do not trust submitted media IDs,
    # scene destinations, cue order or clip numbering.
    for item in items:
        require(isinstance(item,dict) and isinstance(item.get('id'),str) and type(item.get('num')) is int,
                '원본과 샷 번호를 확인하세요.')
        source = sources.get(item['id'])
        require(source and item.get('job')==source['job'], '원본이 바뀌었습니다. 영상 목록을 다시 여세요.')
        require(not source['legacy'], '이전 버전 영상은 재생만 가능합니다.')
        key = (item['id'],item['num'])
        require(key not in locked, '이 샷의 앞선 추가 제작 결과를 먼저 확인하세요.')
        require(key not in seen, '같은 샷을 두 번 선택했습니다.')
        seen.add(key)
        if item['num']==0:
            # The whole scene again, exactly as its latest version was submitted.
            source = dict(source['newest'],id=source['id']) if source['version']==1 else source
            require(item['id']==source['film'] and type(source['plan'].get('seconds')) is int, '이 영상은 전체를 다시 뽑을 수 없습니다.')
            ordered.append((source,dict(num=0,planNum=0),item,0,source['plan']['seconds'],[]))
            continue
        shots = _shots(source)
        require(1<=item['num']<=len(shots), '원본에서 샷을 찾을 수 없습니다.')
        shot = shots[item['num']-1]
        start,end,refs = _interval(source,shot,item,sources)
        ordered.append((source,shot,item,start,end,refs))
    # Neighbours are made in story order, so one can start from the new clip before it.
    ordered.sort(key=lambda x:(x[0]['scene'],x[0]['group'],x[1]['planNum'],x[0]['version']))
    clips = _clips(runner,ep,limit)
    cut = _cut(sources,clips,_picks(runner,ep,limit))
    files = {**sources,**clips}
    batch = {}
    for source,shot,*_ in ordered:
        batch.setdefault((source['film'],shot['planNum']),[]).append((source['id'],shot['num']))
    specs, prices, hashes = [], {}, {}
    check_disk(runner.output)
    with runner.connector() as hf:
        project(hf,runner.scope)
        minimum,maximum = _duration_range(hf, limit)
        for source,shot,item,start,end,refs in ordered:
            refs, before = _beside(refs,source,shot,sources,cut)
            fresh = batch.get(before[:2],[]) if before else []
            after = before[2:] if before and before[2:] in fresh else fresh[-1] if fresh else None
            seconds=max(minimum,math.ceil(end-start-1e-5))
            require(seconds<=maximum, f'생성 길이는 {maximum}초 이내로 선택하세요.')
            for gid in [source['id']]+[ref[1] for ref in refs]:
                if gid not in hashes:
                    checksum = media._sha(files[gid]['path'])
                    require(not files[gid]['sha'] or files[gid]['sha']==checksum, '원본이 생성 기록과 다릅니다.')
                    hashes[gid] = (files[gid]['job'],checksum)
            if not shot['num']:
                plan, note, custom = source['plan'], item.get('note',''), item.get('prompt','')
                require(isinstance(note,str) and len(note)<=1000 and isinstance(custom,str) and len(custom)<=16000,
                        '메모는 1,000자, 프롬프트는 16,000자 이내로 작성하세요.')
                prompt = custom.strip() or (plan.get('finalPrompt') or plan['prompt'])+(f"\n\nDirector's note: {note.strip()}" if note.strip() else '')
                tracks = plan.get('mediaIds',[])
                price = estimate(hf,'video',dict(settings,duration=seconds,prompt=prompt,medias=tracks))[0]
                specs.append(dict(line=dict(id=source['id'],num=0,prompt=prompt,seconds=seconds,cost=price,frames=len(tracks),
                                            frameRoles=[],start=0,end=seconds),refs=[],tracks=tracks,after=None))
                continue
            if seconds not in prices:
                prices[seconds] = estimate(hf,'video',dict(settings,duration=seconds))[0]
            roles = [r[0] for r in refs]
            prompt, tracks = _prompt(source,shot,item,seconds,end-start,roles)
            line = dict(id=source['id'],num=shot['num'],prompt=prompt,seconds=seconds,cost=prices[seconds],
                        frames=len(roles),frameRoles=roles,start=round(start,6),end=round(end,6))
            specs.append(dict(line=line,refs=refs,tracks=tracks,after=after))
    total = round(sum(spec['line']['cost'] for spec in specs),6)
    ticket = secrets.token_urlsafe(32)
    with runner.lock:
        _budget(runner,ep,total,limit)
        store = {key:q for key,q in getattr(runner,'pickup_tickets',{}).items() if q['expires']>time.monotonic()}
        while len(store)>=16:
            store.pop(next(iter(store)))
        store[ticket] = dict(expires=time.monotonic()+900,episode=ep,scope=dict(runner.scope),limit=limit,model=settings['model'],
                             specs=specs,hashes=hashes,total=total)
        runner.pickup_tickets=store
    return dict(ticket=ticket,total=total,limit=limit,model=settings['model'],lines=[x['line'] for x in specs])


def _locked(runner, ep, limit):
    """Shots whose latest extra take is unfinished or uncertain. A new number would risk paying twice."""
    latest = {(p['source'],p['num']):p['status'] for p in _pickups(runner,ep,limit)}
    return {key for key,status in latest.items() if status not in ('done','rejected')}


def _claim(runner, ep, line, source, amount):
    # Commit BEFORE calling generate_video. Ambiguous submissions stay locked.
    whole = not line['num']
    version = next_ordinal(runner,line['id'])+1 if whole else 0
    base = line['id']+'-ALT' if whole else f"{line['id']}-SH{line['num']:02d}-ADD"
    try:
        with runner.ledger.connect() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS studio_pickups(
                id TEXT PRIMARY KEY, episode TEXT NOT NULL, source TEXT NOT NULL,
                origin_job TEXT NOT NULL, num INTEGER NOT NULL, job TEXT, status TEXT NOT NULL,
                cost REAL NOT NULL, prompt TEXT NOT NULL, start REAL, end REAL)""")
            made = db.execute("SELECT sql FROM sqlite_master WHERE name='studio_pickups'").fetchone()[0]
            if 'UNIQUE(origin_job,num)' in made:
                # Older tables allowed one extra take per shot. Keep that table and copy its rows.
                db.execute('ALTER TABLE studio_pickups RENAME TO studio_pickups_single')
                db.execute(made.replace('UNIQUE(origin_job,num)','').rstrip(') \n').rstrip(',')+')')
                db.execute('INSERT INTO studio_pickups SELECT * FROM studio_pickups_single ORDER BY rowid')
            count = db.execute('SELECT count(*) FROM studio_pickups WHERE source=? AND num=?',(line['id'],line['num'])).fetchone()[0]
            pid = base + (str(version) if whole else str(count+1) if count else '')
            db.execute("""INSERT INTO studio_pickups(id,episode,source,origin_job,num,status,cost,prompt,start,end)
                            VALUES(?,?,?,?,?,'waiting',?,?,?,?)""",
                       (pid,ep,line['id'],source['job'],line['num'],amount,line['prompt'],line['start'],line['end']))
    except sqlite3.IntegrityError:
        raise ValueError('다른 창에서 이미 제출한 추가 샷입니다. 진행 내역을 확인하세요.') from None
    return pid


def _mark(runner,pid,status,job=None):
    runner.ledger.execute('UPDATE studio_pickups SET status=?,job=coalesce(?,job) WHERE id=?',(status,job,pid))


def _collect(runner,hf,pid,job):
    root = runner.output / '추가 샷'
    root.mkdir(exist_ok=True)
    require(root.resolve().parent==runner.output.resolve() and JOB.fullmatch(job), '추가 샷의 저장 위치를 확인하세요.')
    target = root / f'{pid}_{job}.mp4'
    require(not target.is_symlink(), '저장 경로를 확인하세요.')
    if not target.is_file():
        try:
            url = wait_result(hf,job,lambda msg:runner.update(message=msg))
        except Rejected:
            _mark(runner,pid,'rejected')
            raise
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            part = Path(tmp)/'pickup.mp4'
            media._download(url,part)
            media._probe(part)
            media._publish(part,target)
    _mark(runner,pid,'done')
    return target


def _produce(runner,quote):
    ep = quote['episode']
    limit = _limit(quote)
    settings = video_settings(limit)
    require(quote['model']==settings['model'], '견적의 모델을 확인하세요.')
    sources = _sources(runner,ep,limit)
    files = {**sources,**_clips(runner,ep,limit)}
    for gid,(job,sha) in quote['hashes'].items():
        require(gid in files and not files[gid]['legacy'] and files[gid]['job']==job
                and media._sha(files[gid]['path'])==sha,
                '승인한 원본 파일이 변경되어 추가 제작을 중단했습니다.')
    spent, made, refused, remade = 0, {}, [], {}
    with runner.connector() as hf:
        project(hf,quote['scope'])
        minimum,maximum = _duration_range(hf, limit)
        root = folder(hf,quote['scope'],ep+'화',create=True)
        for spec in quote['specs']:
            runner.checkpoint()
            line = spec['line']
            source = sources[line['id']]
            source = source if line['num'] else source['newest']
            require(minimum<=line['seconds']<=maximum, '모델의 지원 길이가 바뀌었습니다. 견적을 다시 확인하세요.')
            title = f"샷 {line['num']} 새 테이크" if line['num'] else f"S#{source['scene']} 전체 다시 뽑기"
            runner.update(current=line['id'],message=title+' · 준비 중')
            target = folder(hf,quote['scope'],'S#'+str(source['scene']),root,create=True)
            require(target and (not source['plan'].get('target') or target==source['plan']['target']),
                    '원본이 생성된 씬 폴더가 변경되었습니다. 확인하세요.')
            refs = []
            for role,gid,index in spec['refs']:
                fresh = made.get(spec.get('after')) if role=='previous' else None
                if fresh:
                    # Only the shot's own length is used; the rest of a minimum-length clip is a held pose.
                    clip, length = fresh
                    data = _frame(dict(path=clip),max(0,_nearest(_timeline(dict(path=clip))[0],length)-1))
                else:
                    data = _frame(files[gid],index)
                asset = dict(source=data,sha=hashlib.sha256(data).hexdigest(),
                             name=f"{line['id']}_SH{line['num']:02d}_{role}.png",kind='image')
                refs.append(dict(role='image',value=upload(hf,quote['scope'],asset)))
            params = dict(settings,duration=line['seconds'],prompt=line['prompt'],
                          folder_id=target,medias=refs+[dict(m,value=remade.get(m['value'],m['value'])) for m in spec['tracks']])
            runner.checkpoint()
            amount,ref = estimate(hf,'video',params)
            require(amount<=line['cost'] and round(spent+amount,6)<=quote['total'],
                    '견적보다 높은 비용이 확인되어 추가 결제 전에 중단했습니다.')
            check_disk(runner.output)
            runner.checkpoint()
            with runner.lock:
                _budget(runner,ep,amount,limit)
                pid = _claim(runner,ep,line,source,amount)
                if (ep,limit) in runner.credit_caps:
                    runner.credit_caps[ep,limit] = round(runner.credit_caps[ep,limit]-amount,6)
            spent=round(spent+amount,6)
            runner.update(cost=spent,message=title+' · 영상 생성 중')
            try:
                job = submit(hf,'video',params,ref)
                _mark(runner,pid,'working',job['id'])
                require(job.get('folder_id') in (None,target), '추가 샷이 저장된 씬 폴더를 확인하세요.')
                if not line['num']:
                    # Name it, so recovery on another computer never takes it for the first version.
                    label_new(hf,quote['scope'],dict(id=pid,target=target,model=settings['model']),job['id'])
                clip = _collect(runner,hf,pid,job['id'])
                made[line['id'],line['num']] = (clip,line['end']-line['start'])
                if not line['num']:
                    remade[source['job']] = job['id']   # The next film of this scene continues the new one.
            except Rejected:
                # Confirmed: no video will come. The other approved shots still go on.
                refused.append(pid)
                continue
            except Exception:
                _mark(runner,pid,'failed')
                raise
            runner.update(completed=[*runner.state['completed'],pid])
    require(not refused, '힉스필드가 거절한 추가 샷이 있습니다. '+', '.join(refused))


def _start(runner,body):
    with runner.lock:
        require(isinstance(body.get('ticket'),str) and body.get('approved') is True,
                '선택한 추가 샷의 제작 승인이 필요합니다.')
        require(not runner.state['busy'],'이미 진행 중인 작업이 있습니다.')
        tickets = getattr(runner,'pickup_tickets',{})
        q = tickets.get(body['ticket'])
        require(q and q['expires']>time.monotonic() and q['scope']==runner.scope,
                '견적이 만료됐습니다. 다시 확인하세요.')
        # The original Muse-only client used "limit" for the credit amount.
        if 'creditLimit' in body:
            limit, amount = _limit(body), body['creditLimit']
        else:
            limit, amount = 30, body.get('limit')
        require(limit==q['limit'] and q['model']==video_settings(limit)['model']
                and body.get('episode',q['episode'])==q['episode'], '견적을 받은 회차와 영상 버전을 확인하세요.')
        require(_number(amount) and amount==q['total'],'확인한 예상 합계와 승인 금액이 다릅니다.')
        _budget(runner,q['episode'],q['total'],limit)
        locked = _locked(runner,q['episode'],limit)
        require(all((x['line']['id'],x['line']['num']) not in locked for x in q['specs']),
                '앞선 추가 제작 결과를 확인해야 하는 샷이 있습니다. 영상 목록을 확인하세요.')
        runner.start(_produce,runner,q)
        del tickets[body['ticket']]
    return dict(started=True,limit=limit,model=q['model'])


def _locate(runner,body):
    limit = _limit(body)
    gid, job = body.get('id'),body.get('job')
    require(isinstance(gid,str) and isinstance(job,str) and JOB.fullmatch(job), '영상 번호를 확인하세요.')
    base = gid.partition('-SH')[0]
    alt = re.search(r'-ALT\d+$',base,re.ASCII)
    match = GROUP.fullmatch(base[:alt.start()] if alt else base)
    require(match and match[3].endswith(f'{limit}s') and body.get('episode',match[1])==match[1],
            '원본 영상 번호를 확인하세요.')
    if gid==base and not alt:
        src = _sources(runner,match[1],limit).get(base)
        require(src and src['job']==job,'원본 영상을 찾을 수 없습니다.')
        target = src['path']
        if limit==45 and src['sha']:
            require(media._sha(target)==src['sha'], '원본이 생성 기록과 다릅니다.')
    else:
        row = next((x for x in _pickups(runner,match[1],limit) if x['id']==gid and x['job']==job),None)
        require(row and (gid==base or re.fullmatch(re.escape(base)+r'-SH\d+-ADD\d*',gid)), '추가 샷을 찾을 수 없습니다.')
        target = runner.output/'추가 샷'/f'{gid}_{job}.mp4'
        if not target.is_file() or row['status']!='done':
            require(not runner.state['busy'],'추가 샷을 준비하고 있습니다.')
            with runner.connector() as hf:
                project(hf,runner.scope)
                target = _collect(runner,hf,gid,job)
    require(target.resolve().is_relative_to(runner.output.resolve()),'영상 저장 경로를 확인하세요.')
    return target


def _video_response(runner,body):
    return FileResponse(_locate(runner,body),media_type='video/mp4',
                        headers={'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'})


@lru_cache(maxsize=512)
def _thumb(path, size, modified, at):
    proc = subprocess.run(['ffmpeg','-v','error','-ss',f'{at:.3f}',*media._INPUT,path,'-map','0:v:0','-frames:v','1',
                           '-vf','scale=320:-2','-an','-c:v','mjpeg','-q:v','5','-f','image2pipe','-'],
                          stdin=subprocess.DEVNULL,capture_output=True,timeout=60,
                          creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    require(proc.returncode==0 and proc.stdout.startswith(b'\xff\xd8'),'미리보기 그림을 만들지 못했습니다.')
    return 'data:image/jpeg;base64,'+base64.b64encode(proc.stdout).decode('ascii')


def _still(runner,body):
    at = body.get('at')
    require(_number(at) and 0<=at<=120,'미리보기 시각을 확인하세요.')
    path = _locate(runner,body)
    stat = path.stat()
    return dict(image=_thumb(path,stat.st_size,stat.st_mtime_ns,round(at,2)))


def _export(runner,body):
    """Cut the chosen takes into numbered files in a new folder. Originals and earlier exports stay."""
    ep, limit, items = _episode(body), _limit(body), body.get('items')
    require(isinstance(items,list) and 1<=len(items)<=300, '내보낼 샷을 확인하세요.')
    require(runner.output,'영상 저장 폴더를 먼저 설정하세요.')
    sources, clips = _sources(runner,ep,limit), _clips(runner,ep,limit)
    jobs, seen = [], set()
    for item in items:
        source, clip = _resolve(item,sources,clips)
        slot = (source['film'],item['shot'])
        require(slot not in seen, '같은 샷을 두 번 선택했습니다.')
        seen.add(slot)
        take = int(clip['id'].rpartition('-ADD')[2] or 1)+1 if item.get('take') else 1
        times = _timeline(clip)[0]
        lo, hi = _nearest(times,clip['start']), _nearest(times,clip['end'])
        require(lo<hi,'내보낼 구간에 영상 프레임이 없습니다.')
        jobs.append((source['scene'],source['group'],item['shot'],source['version'],take,clip['path'],lo,hi,times[lo],times[hi]))
    jobs.sort()
    check_disk(runner.output)
    root = runner.output/'고른 샷'
    root.mkdir(exist_ok=True)
    require(root.resolve().parent==runner.output.resolve(),'저장 위치를 확인하세요.')
    target = root/f"{ep}화_{limit}초_{time.strftime('%Y%m%d-%H%M%S')}"
    require(not target.exists(),'방금 내보냈습니다. 잠시 후 다시 누르세요.')
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        part = Path(tmp)/'shots'
        part.mkdir()
        def cut(entry):
            order,(scene,group,num,version,take,path,lo,hi,start,end) = entry
            name = f'{order:03d}_{ep}_S{scene:02d}_G{group:02d}_SH{num:02d}_V{version}_T{take}.mp4'
            meta = media._probe(path)
            media._encode(path,part/name,lo,hi,start,end,meta['audio'],name[:-4],color=meta['color'])
            media._validate_clip(part/name,name[:-4],hi-lo,meta['audio'])
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(cut,enumerate(jobs,1)))
        part.rename(target)
    return dict(folder=str(target),count=len(jobs))


def handle(runner,action,body):
    require(isinstance(body,dict),'영상 요청을 확인하세요.')
    if action=='pickupList':
        return _catalog(runner,_episode(body),_limit(body))
    if action=='pickupQuote':
        return _quote(runner,body)
    if action=='pickupStart':
        return _start(runner,body)
    if action=='pickupVideo':
        return _video_response(runner,body)
    if action=='pickupPick':
        return _pick(runner,body)
    if action=='pickupStill':
        return _still(runner,body)
    if action=='pickupExport':
        return _export(runner,body)
    raise ValueError('지원하지 않는 영상 요청입니다.')

