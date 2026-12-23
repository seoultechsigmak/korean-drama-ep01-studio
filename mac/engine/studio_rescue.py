"""Recovery of episode masters. Only a fresh, explicit rejection ticket may submit."""
import json
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path

import studio_episode_run as episode_run
import studio_media as media
from studio_pipeline import Pipeline, estimate, submit, video_settings


_GROUP = re.compile(r'E([1-9]\d*-[1-9]\d*)-S(\d{2,4})-(30s|V2-45s)-G(\d{2,4})')
_NAMED = re.compile(_GROUP.pattern + r'(?:-R\d+)?(?!\d|-R\d)')
_REMADE = re.compile(r'-G\d+-ALT\d+')
_REJECTED = {'nsfw', 'ip_detected', 'failed', 'canceled'}
_CHANGED = '제작 기록이 바뀌었습니다. 영상을 다시 확인하세요.'


def _check(ok, message=_CHANGED):
    if not ok:
        raise ValueError(message)


def _gate(runner):
    # An estimate in another tab may otherwise download and finalize the same job twice.
    with runner.lock:
        if not hasattr(runner, 'rescue_lock'):
            runner.rescue_lock = threading.Lock()
        return runner.rescue_lock


def folder_jobs(hf, scope, target, model):
    """Read all generation placements under exactly one folder, including empty pages."""
    _check(target and model)
    query = dict(scope, folder_id=target, source_types=['job'], output_kinds=['video'],
                 model_ids=[model], size=50)
    seen, rows = set(), {}
    while True:
        page = hf.call('list_project_assets', query.copy())
        _check(isinstance(page,dict) and not page.get('error') and isinstance(page.get('items'), list)
               and isinstance(page.get('has_more'),bool)
               and all(page.get(k,v)==v for k,v in scope.items()), '씬 영상을 조회할 수 없습니다.')
        for row in page['items']:
            issue = '씬 영상 목록이 불완전해 제출하지 않았습니다.'
            _check(isinstance(row,dict) and row.get('type') and row.get('folder_id'),issue)
            if row['type']=='job' and row['folder_id']==target:
                _check(row.get('output_kind') and (row['output_kind']!='video' or
                       row.get('model_id') and re.fullmatch(r'[a-zA-Z0-9_-]{1,128}',row.get('item_id') or '')),issue)
            if (row.get('type') == 'job' and row.get('output_kind') == 'video'
                    and row.get('model_id') == model and row.get('folder_id') == target
                    and all(row.get(k,v)==v for k,v in scope.items())
                    and re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', row.get('item_id') or '')):
                rows[row['item_id']] = row
        if not page.get('has_more'):
            # A scene made again on purpose is never a candidate for the first version.
            return [r for r in rows.values() if not _REMADE.search(r.get('name') or '')]
        cursor = page.get('cursor')
        _check(cursor and cursor not in seen, '씬 영상 목록을 끝까지 읽을 수 없습니다.')
        seen.add(cursor)
        query['cursor'] = cursor


def find_existing(hf, scope, target, model, gid, prompt, *, skip=()):
    """Only match complete, scoped generation records. An unreadable lookup is not a miss."""
    problem = '씬 폴더의 원본을 구별할 수 없어 제출하지 않았습니다.'
    named, historical = [], []
    base, _, retry = gid.partition('-R')
    for row in folder_jobs(hf, scope, target, model):
        if row['item_id'] in skip:
            continue
        name = (row.get('name') or '').strip()
        match = _NAMED.fullmatch(name)
        if match:
            stem, _, ordinal = name.partition('-R')
            if stem == base and int(ordinal or 0) >= int(retry or 0):
                named.append((int(ordinal or 0), row))
        else:
            historical.append(row)
    if named:
        # Prefer the most recent explicitly requested replacement over its rejected original.
        latest = max(n for n, _ in named)
        historical = [r for n, r in named if n == latest]
        _check(len(historical) == 1, problem)
    matches = []
    for i in range(0, len(historical), 20):
        rows = historical[i:i+20]
        ids = [r.get('placement_id') for r in rows]
        _check(all(ids) and len(set(ids)) == len(ids), problem)
        result = hf.call('get_project_asset_prompt', dict(scope, placement_ids=ids))
        details = result.get('details') or []
        _check(not result.get('error') and len(details) == len(rows), problem)
        for row, detail in zip(rows, details):
            _check(all(detail.get(k) == row[k] for k in ('item_id', 'folder_id'))
                   and all(detail.get(k, v) == v for k,v in scope.items())
                   and all(detail.get(k,row[k]) == row[k] for k in ('placement_id','model_id','type'))
                   and not detail.get('prompt_truncated')
                   and isinstance(detail.get('prompt'), str) and detail['prompt'].strip(), problem)
            if detail['prompt'].strip() == prompt.strip():
                matches.append(row['item_id'])
    _check(len(matches) <= 1 and (not named or matches), problem)
    return matches[0] if matches else None


def label_new(hf, scope, manifest, job):
    """Only label the just-acknowledged job. Never rename a user's existing asset."""
    gid = manifest.get('attemptId', manifest['id'])
    try:
        row = next((r for r in folder_jobs(hf, scope, manifest['target'], manifest['model'])
                    if r['item_id'] == job), None)
        if not row or not row.get('placement_id') or row.get('name'):
            return
        placement = row['placement_id']
        reply = hf.call('update_project_assets',
                        dict(scope, updates=[dict(placement_id=placement, name=gid)]))
        result, = reply.get('results', [])
        _check(result.get('status') == 'ok' and result.get('placement_id') == placement)
    except (RuntimeError, ValueError, OSError, LookupError, TypeError, AttributeError):
        # The job ID is already durable. Prompt matching remains available on other PCs.
        return


def unknown_videos(runner, hf, target, model):
    """Before approval: retry missing names of our own jobs and report videos nobody can identify."""
    if not target:
        return ''
    try:
        rows = [r for r in folder_jobs(hf, runner.scope, target, model) if not (r.get('name') or '').strip()]
    except (RuntimeError, ValueError, OSError, LookupError, TypeError, AttributeError):
        return '씬 폴더 목록을 확인하지 못했습니다. 확인될 때까지 제출하지 않습니다.'
    if not rows:
        return ''
    db = runner.ledger
    known = {r['job']:r['gid'] for r in db.execute('SELECT gid,job FROM jobs WHERE job IS NOT NULL')} \
        if db.path.is_file() else {}
    strangers = [r for r in rows if r['item_id'] not in known and r.get('status') not in _REJECTED]
    for row in rows:
        gid = known.get(row['item_id'])
        saved = gid and db.execute('SELECT plan FROM studio_review WHERE gid=?', (gid,))
        plan = json.loads(saved[0]['plan']) if saved else {}
        if plan.get('production') is True and plan.get('target') == target:
            label_new(hf, runner.scope, plan, row['item_id'])
    if strangers:
        return (f'이 PC에 기록이 없고 이름도 없는 영상이 씬 폴더에 {len(strangers)}개 있습니다. '
                '다른 PC에서 만든 영상이면 중복 결제가 될 수 있으니 먼저 확인하세요.')
    return ''


def _entries(runner, episode=None, limit=None):
    db = runner.ledger
    if not db.path.is_file() or not db.execute("SELECT 1 FROM sqlite_master WHERE name='studio_review'"):
        return
    for gid,row in db.rows().items():
        match = _GROUP.fullmatch(gid)
        if not match or row['result'] is not None:
            continue
        ep, scene, mode, seq = match.groups()
        seconds = 45 if mode == 'V2-45s' else 30
        if (episode and episode != ep) or (limit and limit != seconds):
            continue
        actual = row.get('storage_gid',gid)
        saved = db.execute('SELECT plan,stage,note FROM studio_review WHERE gid=?',(actual,))
        if not saved or saved[0]['stage']=='씬 검수 보류':
            continue
        record = saved[0]
        try:
            plan = json.loads(record['plan'])
            if not (isinstance(plan,dict) and 'heldJob' not in plan and plan.get('production') is True and plan.get('scope') == runner.scope
                    and plan.get('episode') == ep and plan.get('limit') == seconds
                    and plan.get('id') == gid and plan.get('attemptId',gid) == actual
                    and plan.get('model') == video_settings(seconds)['model']
                    and plan.get('shots') == json.loads(row['shots']) and plan.get('target')
                    and (seconds == 30 or episode_run.wan_master(plan,gid,runner.scope))):
                continue
        except (ValueError,TypeError):
            continue
        state = ('unknown' if not row['job'] else
                 'rejected' if record['stage']=='생성 거절' else 'pending')
        note = {'unknown':'제출 결과 불명 · 씬 폴더에서 영상을 선택하세요.',
                'pending':'기존 영상 확인 중', 'rejected':'생성이 거절됐습니다.'}[state]
        info = dict(id=gid,attemptId=actual,episode=ep,limit=seconds,scene=int(scene),sequence=int(seq),
                    state=state,message=record['note'] or note)
        yield info, plan, row


def _get(runner,body):
    for entry in _entries(runner,body['episode'],body['limit']):
        if entry[0]['id'] == body['id']:
            return entry
    raise ValueError(_CHANGED)


def _status(hf, plan, job, wait=0):
    result = hf.call('jobs_wait',dict(jobs=[dict(index=0,job_id=job)],timeout_seconds=wait))
    rows = result.get('jobs') or []
    _check(not result.get('aborted') and len(rows)==1 and rows[0].get('job_id')==job,
           '같은 작업 ID를 확인할 수 없습니다.')
    row = rows[0]
    _check(row.get('type') in (None,'video') and row.get('model') in (None,plan['model']),
           '영상 모델을 확인할 수 없습니다.')
    return row


def _mark(runner,info,stage,note):
    actual = info['attemptId']
    runner.ledger.execute('''UPDATE studio_review SET stage=?,note=? WHERE gid=? AND EXISTS
        (SELECT 1 FROM jobs WHERE gid=? AND result IS NULL)''',(stage,note,actual,actual))


def _collect(runner,hf,entry,wait=False):
    """Snapshot during automatic sweeps. Only wait for a job started by the operator."""
    info,plan,row = entry
    job = row['job']
    _check(job)
    deadline = time.monotonic()+10800
    try:
        while True:
            status = _status(hf,plan,job,15 if wait else 0)
            state = status['status']
            if state in _REJECTED:
                msg = f'생성 거절 · {state}'
                _mark(runner,info,'생성 거절',msg)
                return dict(state='rejected',message=msg)
            if state=='completed':
                _check(status.get('result_url'), '완료된 영상 주소를 확인할 수 없습니다.')
                break
            if not wait or state=='lookup_failed' or time.monotonic() >= deadline:
                msg = '작업 조회 대기' if state=='lookup_failed' else '렌더 완료 대기'
                _mark(runner,info,'회수 대기',msg)
                return dict(state='pending',message=msg)
            runner.checkpoint()
            time.sleep(3)
        # Consume the verified URL directly. Do not enter a second long poll or any paid path.
        class Snapshot(Pipeline):
            def fetch(self, ident, path):
                _check(ident==job)
                media._download(status['result_url'], path)
                return path
        with tempfile.TemporaryDirectory(dir=runner.output,prefix='.studio-collect-') as tmp:
            episode_run.collect(Snapshot(runner,hf),plan,job,Path(tmp))
        return dict(state='completed',message='원본 저장 완료')
    except Exception as exc:
        detail = str(exc).lower()
        msg = ('Higgsfield 재연결 필요' if any(v in detail for v in ('auth','401','연결','login'))
               else '다운로드 실패 · 다시 가져오세요.' if '403' in detail
               else '조회·다운로드 대기 · 다시 가져오세요.')
        _mark(runner,info,'회수 대기',msg)
        return dict(state='pending',message=msg)


def sweep(runner,episode=None,limit=None):
    """Never create a folder, estimate, submit or resume a paid request here."""
    with _gate(runner):
        return _sweep(runner,episode,limit)


def _sweep(runner,episode,limit):
    from studio_production import project
    with runner.lock:
        if runner.state['busy']:
            return []
    pending = [e for e in _entries(runner,episode,limit) if e[0]['state']=='pending']
    if not pending:
        return []
    results = []
    try:
        with runner.connector() as hf:
            project(hf,runner.scope)
            for entry in pending:
                results.append(dict(id=entry[0]['id'],**_collect(runner,hf,entry)))
    except Exception:
        for info,_,_ in pending[len(results):]:
            _mark(runner,info,'회수 대기','Higgsfield 연결을 확인하세요.')
            results.append(dict(id=info['id'],state='pending',message='Higgsfield 연결을 확인하세요.'))
    return results


def _target(runner,hf,info,plan):
    from studio_production import folder
    parent = folder(hf,runner.scope,info['episode']+'화')
    target = parent and folder(hf,runner.scope,'S#'+str(info['scene']),parent)
    _check(target and target==plan['target'], '원래 회차와 씬 폴더를 확인하세요.')
    return target


def _candidates(runner,hf,entry):
    info,plan,row = entry
    _check(info['state']=='unknown')
    target = _target(runner,hf,info,plan)
    used = {r['job'] for r in runner.ledger.execute('SELECT job FROM jobs WHERE job IS NOT NULL')}
    out = []
    for obj in folder_jobs(hf,runner.scope,target,plan['model']):
        job = obj['item_id']
        if job in used or obj.get('status') in _REJECTED:
            continue
        name = obj.get('name') or obj.get('file_name') or ''
        named = _NAMED.search(name)
        if named and named[0]!=info['attemptId']:
            continue
        label = ' · '.join(filter(None,[name[:180],obj.get('created_at'),obj.get('status'),job[:12]]))
        out.append(dict(job=job,label=label))
    return out


def _bind(runner,info,job):
    _check(re.fullmatch(r'[A-Za-z0-9_-]{1,128}',job))
    actual = info['attemptId']
    with runner.ledger.connect() as db:
        cursor = db.execute('''UPDATE jobs SET job=?,updated=? WHERE gid=? AND job IS NULL AND result IS NULL
            AND NOT EXISTS (SELECT 1 FROM jobs WHERE job=?)''',(job,time.time_ns(),actual,job))
        _check(cursor.rowcount==1)
        db.execute("UPDATE studio_review SET stage='회수 대기',note='' WHERE gid=?",(actual,))


def _budget(runner,info,total):
    key = info['episode'],info['limit']
    ceiling = runner.credit_caps.get(key)
    _check(ceiling is None or total <= ceiling, '남은 크레딧 상한을 초과합니다.')
    return key


def _never_submitted(runner,hf,entry):
    """A lost submission may be replaced only after a complete, late enough lookup finds nothing."""
    wait = 600 - (time.time_ns()-entry[2]['updated'])/1e9
    _check(wait <= 0, f'제출 직후에는 목록에 늦게 나타날 수 있습니다. {int(max(wait,0)//60)+1}분 뒤 다시 확인하세요.')
    _check(not _candidates(runner,hf,entry), '씬 폴더에 후보 영상이 있습니다. 먼저 연결할 영상을 확인하세요.')


def _price(runner,hf,entry,absent=False):
    info,plan,row = entry
    if info['state']=='unknown' and absent is True:
        _never_submitted(runner,hf,entry)
    else:
        _check(info['state']=='rejected' and _status(hf,plan,row['job'])['status'] in _REJECTED,
               '생성 거절을 확인하지 못해 새로 제작할 수 없습니다.')
    target = _target(runner,hf,info,plan)
    _check(type(plan['seconds']) is int and episode_run._valid_length(plan,plan['seconds']))
    params = dict(video_settings(info['limit']),duration=plan['seconds'],prompt=plan.get('finalPrompt') or plan['prompt'],
                  folder_id=target,medias=plan['mediaIds'])
    cost,ref = estimate(hf,'video',params)
    _budget(runner,info,cost)
    return cost,ref,params


def _claim(runner,entry,cost,ordinal,existing_job=None):
    info,plan,row = entry
    gid = info['id']
    with runner.ledger.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('''CREATE TABLE IF NOT EXISTS studio_attempts(
               logical_gid TEXT,attempt_gid TEXT PRIMARY KEY,ordinal INTEGER,UNIQUE(logical_gid,ordinal))''')
        last = db.execute('''SELECT ordinal,attempt_gid FROM studio_attempts
                             WHERE logical_gid=? ORDER BY ordinal DESC LIMIT 1''',(gid,)).fetchone()
        _check((last['attempt_gid'] if last else gid)==info['attemptId'])
        previous = db.execute('''SELECT plan FROM studio_review JOIN jobs USING(gid)
            WHERE gid=? AND result IS NULL AND (stage='생성 거절' AND job=? OR ? AND job IS NULL)''',
            (info['attemptId'],row['job'],info['state']=='unknown')).fetchone()
        _check(previous and json.loads(previous['plan'])==plan)
        _check((last['ordinal'] if last else 0) < ordinal < 2**63)
        # Bind an existing remote original in the same transaction as its free claim.
        if existing_job is not None:
            _check(cost == 0 and not db.execute('SELECT 1 FROM jobs WHERE job=?',(existing_job,)).fetchone(),
                   '이미 다른 묶음에 연결된 원본입니다.')
        new = f'{gid}-R{ordinal:02d}'
        db.execute('INSERT INTO studio_attempts VALUES(?,?,?)',(gid,new,ordinal))
        db.execute('INSERT INTO jobs VALUES(?,?,?,?,?,NULL,?)',
                   (new,row['fingerprint'],row['shots'],cost,existing_job,time.time_ns()))
        db.execute('INSERT INTO job_refs VALUES(?,?)',(new,row.get('hashes') or '{}'))
        db.execute('INSERT INTO studio_review(gid,plan,stage,note) VALUES(?,?,?,?)',
                   (new,json.dumps(dict(plan,attemptId=new)),'회수 대기' if existing_job else '제출 확인 필요',''))
    return dict(info,attemptId=new)


def _retry(runner,ticket):
    from studio_production import project
    info = ticket['entry'][0]
    with runner.connector() as hf:
        project(hf,runner.scope)
        entry = _get(runner,info)
        _check(entry==ticket['entry'] and runner.scope==ticket['scope'])
        cost,ref,params = _price(runner,hf,entry,ticket['absent'])
        _check(cost<=ticket['total'], '영상 가격이 올랐습니다. 비용을 다시 확인하세요.')
        gid = info['id']
        last = int(info['attemptId'].partition('-R')[2] or 0)
        used = {r['job'] for r in runner.ledger.execute(
            'SELECT job FROM jobs WHERE (gid=? OR gid LIKE ?) AND job IS NOT NULL', (gid,gid+'-R%'))}
        # A different PC may have linked the remote R01 (or later) under the base GID.
        # Only advance past known jobs. A newer job still needs its full prompt verified.
        remote = {}
        for row in folder_jobs(hf,runner.scope,params['folder_id'],entry[1]['model']):
            name = (row.get('name') or '').strip()
            if not name.startswith(gid+'-R') or not _NAMED.fullmatch(name):
                continue
            number = int(name.partition('-R')[2])
            _check(number > 0 and number not in remote, '다시 제작한 영상 번호가 중복돼 제출하지 않았습니다.')
            remote[number] = row['item_id']
            if row['item_id'] in used:
                last = max(last, number)
        ordinal = last+1
        existing = find_existing(hf,runner.scope,params['folder_id'],entry[1]['model'],
                                 f'{gid}-R{ordinal:02d}',params['prompt'],skip=used)
        latest = max(remote,default=0)
        if latest >= ordinal:
            _check(existing == remote[latest], '씬 폴더의 영상이 바뀌어 제출하지 않았습니다.')
            ordinal = latest
        if existing:
            cost = 0
        runner.checkpoint()
        with runner.lock:
            key = _budget(runner,info,cost)
            attempt = _claim(runner,entry,cost,ordinal,existing)
            if key in runner.credit_caps:
                runner.credit_caps[key] = round(runner.credit_caps[key]-cost,6)
            runner.update(current=info['id'],cost=cost,message='기존 영상 연결 중' if existing else '새 영상 제출 중')
        # A lost response leaves the fresh attempt locked, without changing its predecessor.
        if not existing:
            reply = submit(hf,'video',params,ref)
            _check(reply.get('folder_id') in (None,params['folder_id']), '제출된 영상의 폴더를 확인하세요.')
            _bind(runner,attempt,reply['id'])
            label_new(hf,runner.scope,dict(entry[1],attemptId=attempt['attemptId']),reply['id'])
        result = _collect(runner,hf,_get(runner,info),wait=True)
        _check(result['state']=='completed',result['message'])


def handle(runner,action,body):
    episode,limit = body.get('episode'),body.get('limit')
    _check(type(limit) is int and limit in (30,45) and isinstance(episode,str)
           and re.fullmatch(r'[1-9]\d*-[1-9]\d*',episode),'회차와 모델을 확인하세요.')
    if action=='rescueList':
        return dict(items=[info for info,_,_ in _entries(runner,episode,limit)])
    _check(isinstance(body.get('id'),str))
    with _gate(runner):
        return _handle(runner,action,body)


def _handle(runner,action,body):
    from studio_production import project
    with runner.lock:
        _check(not runner.state['busy'],'현재 작업이 끝나면 다시 확인하세요.')
        entry = _get(runner,body)
        info = entry[0]
        if not hasattr(runner,'rescue_tickets'):
            runner.rescue_tickets = {}
        tickets = runner.rescue_tickets
        for token,item in list(tickets.items()):
            if time.monotonic()>=item['expires']:
                del tickets[token]
        if action=='rescueStart':
            _check(isinstance(body.get('ticket'),str))
            ticket = tickets.pop(body.get('ticket'),None)
            _check(ticket and ticket['entry']==entry and ticket['scope']==runner.scope
                   and body.get('approved') is True and type(body.get('creditLimit')) in (float,int)
                   and body['creditLimit']==ticket['total'], '새로 제작할 영상과 비용을 다시 확인하세요.')
            _budget(runner,info,ticket['total'])
            runner.start(_retry,runner,ticket)
            return dict(started=True)
    _check(action in ('rescueCollect','rescueQuote','rescueLink'))
    with runner.connector() as hf:
        project(hf,runner.scope)
        if action=='rescueQuote':
            absent = body.get('confirmedAbsent') is True
            total,_,_ = _price(runner,hf,entry,absent)
            token = secrets.token_urlsafe(24)
            with runner.lock:
                _check(not runner.state['busy'] and entry==_get(runner,body))
                tickets[token] = dict(entry=entry,absent=absent,scope=dict(runner.scope),total=total,expires=time.monotonic()+900)
            return dict(ticket=token,total=total)
        if info['state']=='unknown':
            options = _candidates(runner,hf,entry)
            if action=='rescueCollect':
                return dict(candidates=options)
            job = body.get('job')
            _check(job in {opt['job'] for opt in options},'현재 씬과 영상 모델이 일치하지 않습니다.')
            with runner.lock:
                _check(not runner.state['busy'] and entry==_get(runner,body))
                _bind(runner,info,job)
            return dict(linked=True,**_collect(runner,hf,_get(runner,body)))
        _check(action=='rescueCollect' and info['state']=='pending')
        return _collect(runner,hf,entry)
