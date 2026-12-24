"""Single human production approval, isolated from legacy delivery and review receipts."""

import hashlib
import json
import re
import tempfile
import time
from pathlib import Path

import studio_media as media


def _require(value, message):
    if not value:
        raise ValueError(message)


def raw_path(runner, job):
    root = runner.output / '검토용 원본'
    _require(isinstance(job, str) and re.fullmatch(r'[A-Za-z0-9_-]{1,128}', job)
             and not root.is_symlink() and root.resolve().parent == runner.output.resolve(),
             '영상 ID와 저장 위치를 확인하세요.')
    return root / f'{job}.mp4'


def wan_plans(plans):
    """Map validated public IDs to the V2 ledger without changing the approved text."""
    from studio_production import group_id
    for p in plans:
        _require(p.get('promptVersion') == 2 and p.get('model') == 'happy_wan',
                 '45초는 Happy Wan 프롬프트 버전 2를 사용하세요.')
        seq = p['sequence']
        previous = group_id(p, seq - 1) if seq > 1 else ''
        _require((p.get('previousId') or '') == previous, '같은 씬의 직전 45초 영상을 확인하세요.')
        p['id'] = group_id(p, seq, production=True)
        if previous:
            p['previousId'] = group_id(p, seq - 1, production=True)


def check_legacy_wan(runner, plans, records):
    """An ambiguous submission or a V2 job under an older key must not be bought again."""
    from studio_production import group_id, legacy_id
    for p in plans:
        old = group_id(p, p['sequence'])
        for gid in (old, legacy_id(old)):
            row = records.get(gid)
            if not row:
                continue
            msg = f'{gid} 기존 제출 기록을 확인해야 합니다. 중복 결제를 막기 위해 중단했습니다.'
            _require(row['job'] and runner.ledger.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_review'"), msg)
            saved = runner.ledger.execute('SELECT plan,stage FROM studio_review WHERE gid=?', (gid,))
            _require(len(saved) == 1, msg)
            m = json.loads(saved[0]['plan'])
            result = json.loads(row['result'] or '{}')
            held = saved[0]['stage'] == '씬 검수 보류' and m.get('heldJob') == row['job']
            _require(m.get('id') == gid and m.get('episode') == p['episode'] and m.get('limit') == 45
                     and m.get('model') == 'happy_wan' and m.get('shots') == json.loads(row['shots'])
                     and m.get('promptVersion', 1) == 1 and not m.get('production')
                     and 'DIRECTION V2' not in m.get('prompt', '')
                     and (held or result.get('reviewed') or result.get('generated')), msg)


def wan_master(p, gid, scope):
    return (p.get('id') == gid and '-V2-45s-G' in gid and p.get('limit') == 45
            and p.get('model') == 'happy_wan' and p.get('promptVersion') == 2
            and p.get('production') is True and p.get('scope') == scope)


def _valid_length(p, seconds):
    return (4 if p['limit'] == 30 else 2) <= seconds <= p['limit'] + 0.05


def same_cuts(shots, recorded):
    """The clip covers this plan. A later plan may merge neighbouring shots, never move a cut."""
    if not shots or not recorded:
        return False
    edges = lambda rows: [rows[0]['start']] + [s['end'] for s in rows]
    new, old = edges(shots), edges(recorded)
    return new[0] == old[0] and new[-1] == old[-1] and set(new) <= set(old)


def source(runner, row, plan=None):
    """Confirm a local original independently of the editorial or delivery verdict."""
    from studio_production import duration
    gid, job = row['gid'], row['job']
    msg = f'{gid} 기존 원본과 생성 기록을 대조할 수 없습니다. 다시 결제하지 않습니다.'
    _require(job, msg)
    saved = runner.ledger.execute('SELECT plan,stage FROM studio_review WHERE gid=?', (row.get('storage_gid',gid),))
    _require(len(saved) == 1, msg)
    p = json.loads(saved[0]['plan'])
    _require(p['id'] == gid and (p['limit'] == 30 and '-30s-G' in gid or wan_master(p, gid, runner.scope))
             and p['shots'] == json.loads(row['shots'])
             and p.get('scope', runner.scope) == runner.scope, msg)
    if plan is not None:
        _require(same_cuts(plan.get('shots'), p['shots']) and plan.get('episode') == p['episode']
                 and plan.get('promptVersion',1)==p.get('promptVersion',1)
                 and (p['limit'] != 45 or plan.get('prompt') == p['prompt']),
                 f'{gid} 저장된 영상의 컷 구간 또는 버전이 현재 계획과 다릅니다. 기존 제작 계획을 사용하세요.')
    result = json.loads(row['result'] or '{}')
    if result.get('reviewed') and result.get('delivered') == len(p['shots']):
        path = media.output_paths(runner.output, gid, p['shots'])[0]
        _require(str(path)==result.get('original'), msg)
        expected = result['sha256']
    else:
        path = raw_path(runner, job)
        if result.get('generated'):
            _require(result.get('original') == str(path) and p.get('production') is True, msg)
            expected = result['sha256']
        else:
            checked = p.get('individual') or p.get('splitReview') or {}
            _require(p.get('heldJob') == job and saved[0]['stage']=='씬 검수 보류'
                     and checked.get('scope', runner.scope) == runner.scope, msg)
            expected = checked.get('sha')
    _require(path.is_file() and not path.is_symlink(), msg)
    checksum = media._sha(path)
    _require(not expected or expected == checksum, msg)
    seconds = duration(path, 'video')
    _require(_valid_length(p, seconds), msg)
    return dict(job=job, duration=seconds, original=str(path), sha256=checksum, manifest=p)


def held(runner, original):
    """True while a clip failed review and the user has not chosen to keep it."""
    if original['manifest'].get('heldJob') != original['job']:
        return False
    if not runner.ledger.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='human_review'"):
        return True
    row = runner.ledger.execute('SELECT choice FROM human_review WHERE job=?', (original['job'],))
    return not (row and json.loads(row[0]['choice']).get('mode') == 'keep')


def binding(runner, row):
    original = source(runner, row)
    signature = [row['job'], row['fingerprint'], original['sha256'], original['manifest']['mediaIds']]
    return hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()


def _ordinal(name):
    return int(name.partition('-R')[2] or 0)


def submitted(p, records):
    """The record of this very plan. A film made before it does not count."""
    row = records.get(p['id'])
    return row if row and _ordinal(row.get('storage_gid',p['id'])) >= _ordinal(p.get('attemptId',p['id'])) else None


def settled(row, stage, plan):
    """Only a film with a known outcome may be made again. Anything else could be paid twice."""
    # '생성 거절' is written only after Higgsfield confirmed a terminal rejection.
    return bool(row['job'] and (row['result'] or stage == '생성 거절'
                                or stage == '씬 검수 보류' and plan.get('heldJob') == row['job']))


def originals(runner, plans, records):
    """Every chosen film is made. Earlier films serve only as the clip before an unchosen one."""
    already, chosen = {}, set()
    for p in plans:
        gid = p['id']
        _require(gid not in chosen, '중복된 영상이 있습니다.')
        chosen.add(gid)
        p.pop('attemptId', None)                    # Never trust the browser with a version number.
        row = records.get(gid)
        if row:
            saved = runner.ledger.execute('SELECT plan,stage FROM studio_review WHERE gid=?', (row.get('storage_gid',gid),))
            _require(len(saved) == 1 and settled(row, saved[0]['stage'], json.loads(saved[0]['plan'])),
                     f'{gid} 이전 제출 결과를 먼저 확인하세요. 중복 결제를 막기 위해 중단했습니다.')
            p['attemptId'] = f'{gid}-R{next_ordinal(runner, gid):02d}'
    for p in plans:
        prev = p.get('previousId')
        if (any(r.get('previous') for r in p['refs']) and prev in records
                and prev not in chosen and prev not in already):
            already[prev] = source(runner, records[prev])
    return already, plans


def next_ordinal(runner, gid):
    """R01 is the second version. Whole-scene remakes (ALT2, ALT3) share the same count."""
    last = 0
    with runner.ledger.connect() as db:
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if 'studio_attempts' in tables:
            last = db.execute('SELECT coalesce(max(ordinal),0) FROM studio_attempts WHERE logical_gid=?', (gid,)).fetchone()[0]
        if 'studio_pickups' in tables:
            for (pid,) in db.execute('SELECT id FROM studio_pickups WHERE source=? AND num=0', (gid,)):
                last = max(last, int(pid.rpartition('-ALT')[2])-1)
    return last+1


def collect(batch, p, job, tmp):
    """Save the submitted master; no QC, edit, delivery or further paid calls here."""
    from studio_production import duration
    runner = batch.runner
    gid = p['id']
    _require(p.get('scope') == runner.scope, '원본 프로젝트가 변경됐습니다.')
    _require(p['limit'] == 30 or wan_master(p, gid, runner.scope), '원본 영상의 모델과 버전이 다릅니다.')
    storage = p.get('attemptId', gid)
    batch.stage(storage, '원본 저장 중')
    path = raw_path(runner, job)
    path.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=tmp, prefix='master-') as folder:
        src = batch.fetch(job, Path(folder) / 'original.mp4')
        length = duration(src, 'video')
        _require(_valid_length(p, length), '영상의 실제 길이를 확인할 수 없습니다.')
        sha = media._sha(src)
        if path.exists() or path.is_symlink():
            _require(path.is_file() and not path.is_symlink() and media._sha(path)==sha,
                     '저장된 원본이 달라 덮어쓰지 않았습니다.')
        else:
            media._publish(src, path)
    result = dict(original=str(path), duration=length, sha256=sha, generated=True,
                  reviewed=False, delivered=0, clips=[], warnings=[])
    with batch.db.connect() as db:
        cursor = db.execute("UPDATE jobs SET result=?, updated=? WHERE gid=? AND job=? AND result IS NULL",
                            (json.dumps(result,ensure_ascii=False), time.time_ns(), storage, job))
        _require(cursor.rowcount == 1, '원본 연결 정보가 변경되었습니다.')
        db.execute("UPDATE studio_review SET stage='영상 생성 완료',note='' WHERE gid=?", (storage,))
    with runner.lock:
        runner.state['completed'].append(gid)
    runner.update(current=gid, message='영상 생성 완료')
    try:
        from studio_screening import write_review
        write_review(runner, p['episode'], p['limit'])
    except Exception:
        batch.db.execute("UPDATE studio_review SET note='영상은 저장됐습니다. 검토 페이지를 다시 여세요.' WHERE gid=?", (storage,))
