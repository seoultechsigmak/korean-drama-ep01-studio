"""Durable stop between preparing the references and submitting the first video."""
import base64
import hashlib
import json
import math
from pathlib import Path
import time

from studio_recovery import ApprovedRun, _check, _digest, _json, _output, _previous, _verify

MIME = {'.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp',
        '.wav':'audio/wav', '.mp3':'audio/mpeg', '.m4a':'audio/mp4'}


def _content(db, sha):
    row = db.execute('SELECT content FROM studio_inputs WHERE sha=?', (sha,)).fetchone()
    _check(row and hashlib.sha256(row[0]).hexdigest() == sha,
           '검토한 레퍼런스 파일을 찾을 수 없거나 내용이 달라졌습니다.')
    return row[0]


def _transition(db, run, data, previous, state):
    # Replace the digest and the phase in a single compare-and-swap. A stale
    # tab, expired approval, or recovery of the first worker cannot start video.
    body = _json(data)
    new = ApprovedRun(run.runner, body, run.spent)
    changed = db.execute("""UPDATE studio_runs SET digest=?,body=?,state=?,epoch=0
        WHERE digest=? AND state=? AND epoch=? AND spent=? AND cap=?""",
        (new.key, body, state, run.key, previous, run.epoch, run.spent, data['cap']))
    _check(changed.rowcount == 1, '레퍼런스 검토 상태가 바뀌었습니다. 진행 내역을 다시 여세요.')
    return new


def freeze(run, batch):
    """Keep exact verified input bytes and Higgsfield IDs, never temporary links."""
    _check(run.data['phase'] == 'references' and batch.spent == run.spent)
    _check(set(batch.ready) == set(run.data['assets']), '준비되지 않은 레퍼런스가 있습니다.')
    with run.db.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        row = db.execute("SELECT body FROM studio_runs WHERE digest=? AND state='active'", (run.key,)).fetchone()
        _check(row and _digest(row[0]) == run.key)
        data = json.loads(row[0])
        _check(data['phase'] == 'references')
        data.update(phase='review', prepared={}, referenceSpent=run.spent)
        for key, (media_id, path) in batch.ready.items():
            _check(isinstance(media_id, str) and media_id and len(media_id) <= 256
                   and '://' not in media_id and not path.is_symlink() and path.is_file())
            raw = path.read_bytes()
            sha = hashlib.sha256(raw).hexdigest()
            asset = data['assets'][key]
            suffix = path.suffix.lower()
            from studio_production import EXT
            _check(raw and suffix in EXT[asset['kind']], '레퍼런스 형식을 확인하세요.')
            if asset.get('original') and asset.get('source'):
                _check(asset['source']['sha'] == sha, '등록한 레퍼런스가 검토 중 바뀌었습니다.')
            if raw.startswith(b'\xff\xd8\xff'):
                suffix = '.jpg'
            elif raw.startswith(b'\x89PNG'):
                suffix = '.png'
            elif raw[:4] == b'RIFF' and raw[8:12] == b'WEBP':
                suffix = '.webp'
            _check(suffix in EXT[asset['kind']])
            db.execute('INSERT OR IGNORE INTO studio_inputs VALUES (?,?)', (sha,raw))
            _content(db, sha)
            data['prepared'][key] = dict(media=media_id, sha=sha, suffix=suffix)
        review = _transition(db, run, data, 'active', 'review')
    run.runner.reference_debit = review.key
    run.runner.update(message='레퍼런스 준비 완료 · 실제 자료 확인 후 영상 제작 승인 대기', cost=run.spent)


def waiting(runner, requested=None):
    if not runner.scope or not runner.ledger.path.is_file():
        return None
    _check(not runner.ledger.path.is_symlink())
    with runner.ledger.connect() as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_runs'").fetchone():
            return None
        row = db.execute("SELECT * FROM studio_runs WHERE state='review'").fetchone()
        if not row:
            return None
        run = ApprovedRun(runner, row['body'], row['spent'], row['epoch'])
        data = run.data
        _check(run.key == row['digest'] and (requested is None or requested == run.key)
               and data['phase'] == 'review' and data['policy'] == runner.recovery_policy
               and data['scope'] == runner.scope and data['output'] == _output(runner)
               and data['cap'] == row['cap'] and data['referenceSpent'] == run.spent
               and set(data['prepared']) == set(data['assets']),
               '검토 중인 레퍼런스와 요청이 다릅니다. 진행 내역을 다시 여세요.')
        return run


def _review(runner, request):
    _check(not runner.state['busy'] and isinstance(request.get('id'), str),
           '진행 내역에서 레퍼런스 검토를 선택하세요.')
    run = waiting(runner, request['id'])
    _check(run, '이미 처리했거나 만료된 레퍼런스입니다.')
    return run


def summary(run):
    data = run.data
    uses = {key:[] for key in data['assets']}
    groups = []
    for p in data['plans']:
        groups.append(dict(id=p['id'], seconds=p['seconds'], cost=data['prices'][p['id']], prompt=p['prompt']))
        for ref in p['refs']:
            if 'asset' in ref:
                uses[ref['asset']].append(p['id'])
    assets = [dict(key=key, kind=a['kind'], category=a.get('original') if a.get('original') == 'previs'
                   else a.get('category',a['kind']), label=a.get('label') or a.get('name') or a['kind'],
                   groups=list(dict.fromkeys(uses[key]))) for key,a in data['assets'].items()]
    return dict(id=run.key, episode=data['episode'], seconds=data['seconds'], spent=run.spent, cap=data['cap'],
                videoCost=round(sum(data['prices'].values()),6), groups=groups, assets=assets)


def preview(runner, request):
    run = _review(runner, request)
    key = request.get('key')
    entry = run.data['prepared'].get(key) if isinstance(key,str) else None
    _check(entry and entry['suffix'] in MIME, '확인할 이미지나 음성을 선택하세요.')
    with run.db.connect() as db:
        raw = _content(db, entry['sha'])
    return dict(content=base64.b64encode(raw).decode('ascii'), mime=MIME[entry['suffix']])


def _budget(runner,run):
    scope = run.data['episode'], run.data['seconds']
    if scope in runner.credit_caps and getattr(runner, 'reference_debit', None) != run.key:
        runner.credit_caps[scope] = max(0,round(runner.credit_caps[scope]-run.spent,6))
        runner.reference_debit = run.key
    return runner.credit_caps.get(scope,math.inf)


def authorize(runner,request):
    run = _review(runner,request)
    data = run.data
    cap = request.get('limit')
    _check(request.get('reviewed') is True and request.get('approved') is True
           and type(cap) in (float,int) and math.isfinite(cap) and cap == data['cap'],
           '준비한 레퍼런스와 승인 상한을 확인한 뒤 영상 제작을 승인하세요.')
    _check(round(cap-run.spent,6) <= _budget(runner,run)
           and round(sum(data['prices'].values())+run.spent,6) <= cap, '남은 승인 상한이 부족합니다.')
    _verify(data,runner)
    _check(_previous(runner,data['plans']) == data['previous'])
    from studio_production import check_disk, legacy_id, available_output
    check_disk(runner.output)
    records = run.db.rows()
    for p in data['plans']:
        _check(p['id'] not in records and legacy_id(p['id']) not in records, '이미 제출한 묶음입니다.')
        available_output(runner.output,p)
    with run.db.connect() as db:
        db.execute('BEGIN IMMEDIATE')
        for ref in data['prepared'].values():
            _content(db,ref['sha'])
        data.update(phase='video', videoApproved=time.time_ns(), reviewedDigest=run.key)
        approved = _transition(db,run,data,'review','active')
    runner.start(runner._approved_worker,approved)
    return {'started':True}


def discard(runner,request):
    run = _review(runner,request)
    _check(request.get('discard') is True, '검토 종료 여부를 확인하세요.')
    _budget(runner,run)
    with run.db.connect() as db:
        changed = db.execute("""UPDATE studio_runs SET state='discarded',body=NULL
            WHERE digest=? AND state='review' AND spent=?""",(run.key,run.spent))
        _check(changed.rowcount == 1)
        db.execute('DELETE FROM studio_inputs')
    runner.update(message='영상 제작 없이 검토 종료 · 준비된 힉스필드 에셋은 유지됩니다.',error='',cost=run.spent)
    return {'discarded':True}


def restore_ready(run, batch, tmp):
    """Rehydrate exactly what was shown. Never call paid() or re-resolve assets here."""
    data = run.data
    _check(data['phase'] == 'video' and data.get('videoApproved') and data.get('reviewedDigest')
           and set(data['prepared']) == set(data['assets']), '영상 제작 승인이 필요합니다.')
    with run.db.connect() as db:
        for key,entry in data['prepared'].items():
            from studio_production import EXT
            _check(entry['suffix'] in EXT[data['assets'][key]['kind']])
            raw = _content(db,entry['sha'])
            path = tmp / (key+entry['suffix'])
            path.write_bytes(raw)
            batch.ready[key] = (entry['media'],path)
