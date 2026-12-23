"""Reference images come first. A film of the chosen scenes is sold only when none is missing."""

import base64
import json
from pathlib import Path
import re
import tempfile
import unicodedata

ACTIONS = {'refList', 'refImage', 'refRemove', 'refRestore'}
POLICY = 'refs-v1'
MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp'}


def ident(episode, scene, ref):
    """Cast sheets and props are shared by the episode. Any other image belongs to its scene.
    studio-refs.js builds the same text."""
    category = 'voice' if ref.get('role') == 'audio' else ref.get('category', 'etc')
    shared = ref.get('castKey') or category == 'prop'
    name = unicodedata.normalize('NFC', str(ref.get('castKey') or ref.get('label') or ''))
    return '|'.join([episode, '' if shared else str(scene), category, name])


def _rows(runner):
    runner.ledger.execute('''CREATE TABLE IF NOT EXISTS studio_reference_files(
        id TEXT PRIMARY KEY, job TEXT NOT NULL DEFAULT '', removed TEXT NOT NULL DEFAULT '[]')''')
    return {r['id']: dict(job=r['job'], removed=json.loads(r['removed']))
            for r in runner.ledger.execute('SELECT * FROM studio_reference_files')}


def _save(runner, key, job, removed):
    runner.ledger.execute('INSERT OR REPLACE INTO studio_reference_files VALUES (?,?,?)',
                          (key, job or '', json.dumps(removed)))


def bind(runner, p, assets):
    """Name every reference of a plan and take out the pictures the user removed."""
    if ('removed',) not in assets:
        assets[('removed',)] = _rows(runner)
    for r in p['refs']:
        r.pop('refId', None)
        r.pop('skipJobs', None)
        r.pop('keepJob', None)
        if r.get('role') not in ('image', 'audio') or r.get('previsSheet'):
            continue
        r['refId'] = ident(p['episode'], p['scene'], r)
        saved = assets[('removed',)].get(r['refId'], {})
        gone = saved.get('removed')
        if r['role'] == 'image' and saved.get('job'):
            r['keepJob'] = saved['job']
        if r['role'] != 'image' or not gone or r.get('attachment'):
            continue
        r['skipJobs'] = gone
        if r.get('castKey'):
            r['regenerate'] = True
            r['brief'] = str(r.get('brief') or '').strip() or 'Keep the same person, hair and outfit as the source sheet.'
        else:
            for name in ('url', 'locationPhoto', 'lookupTitle'):
                r.pop(name, None)
            r['realLocation'] = False


def pending(asset):
    return asset.get('state') in ('missing', 'check')


def record(runner, plans, assets, rows):
    """Remember which finished picture belongs to which reference, and return the names per row."""
    known, names = _rows(runner), {}
    for p in plans:
        for r in p['refs']:
            if r.get('refId') and r.get('asset') in assets:
                names.setdefault(r['asset'], {})[r['refId']] = r['role']
    for key, ids in names.items():
        job = '' if pending(assets[key]) else assets[key].get('madeJob', '')
        for name, role in ids.items():
            old = known.get(name, dict(job='', removed=[]))
            if role == 'image' and old['job'] != job:
                _save(runner, name, job, old['removed'])
    for row in rows:
        row['ids'] = list(names.get(row['key'], ()))


def _picture(runner, job):
    if not re.fullmatch(r'[\w-]{1,80}', job or ''):
        raise ValueError('아직 만든 이미지가 없습니다.')
    return runner.output / '참조 이미지' / (job + '.png')


def make(runner, assets, names, limit):
    """Buy only the missing references. Each one stands alone, so one failure keeps the rest."""
    from studio_pipeline import Pipeline
    from studio_production import project
    failed = []
    with runner.connector() as hf, tempfile.TemporaryDirectory(dir=runner.output, prefix='.studio-review-') as temp:
        project(hf, runner.scope)
        batch = Pipeline(runner, hf, limit)
        batch.production = True
        for number, (key, asset) in enumerate(assets.items(), 1):
            runner.checkpoint()
            runner.update(current=asset['label'], message=f'이미지·음성 준비 {number}/{len(assets)}')
            try:
                batch.prepare_assets({key: asset}, Path(temp))
                job, path = batch.ready[key]
                if asset['kind'] == 'image':
                    target = _picture(runner, job)
                    target.parent.mkdir(exist_ok=True)
                    target.write_bytes(path.read_bytes())
                    rows = _rows(runner)
                    for name in names.get(key, ()):
                        _save(runner, name, job, rows.get(name, {}).get('removed', []))
            except (RuntimeError, ValueError, OSError) as exc:
                if runner.state.get('control') == 'cancel':
                    raise
                failed.append(f'{asset["label"]} · {str(exc)[:300]}')
        episode = next(iter(assets.values()))['episode']
        for cap in [k for k in runner.credit_caps if k[0] == episode]:
            runner.credit_caps[cap] = round(runner.credit_caps[cap] - batch.spent, 6)
    if failed:
        raise ValueError('준비하지 못한 자료가 있습니다. ' + ' / '.join(failed))


def handle(runner, action, body):
    if action == 'refList':
        return dict(items={k: dict(removed=len(v['removed']), made=v['job']) for k, v in _rows(runner).items()})
    name = body.get('id')
    if not isinstance(name, str) or not re.fullmatch(
            r'[1-9]\d*-[1-9]\d*\|\d*\|(character|location|prop|etc)\|[^|\x00-\x1f]{1,400}', name):
        raise ValueError('이미지를 다시 선택하세요.')
    if action == 'refImage':
        job = _rows(runner).get(name, {}).get('job')
        path = _picture(runner, job)
        if not path.is_file():
            # Made before this feature, or on another computer.
            from studio_pipeline import Pipeline
            from studio_production import project
            path.parent.mkdir(exist_ok=True)
            with runner.connector() as hf, tempfile.TemporaryDirectory(dir=runner.output, prefix='.studio-review-') as temp:
                project(hf, runner.scope)
                Pipeline(runner, hf).fetch(job, Path(temp) / 'image').replace(path)
        data = path.read_bytes()
        kind = '.jpg' if data[:2] == b'\xff\xd8' else '.webp' if data[8:12] == b'WEBP' else '.png'
        return dict(content=base64.b64encode(data).decode('ascii'), mime=MIME[kind])
    with runner.lock:
        if runner.state['busy']:
            raise ValueError('작업이 끝난 뒤 이미지를 바꿀 수 있습니다.')
        row = _rows(runner).get(name, dict(job='', removed=[]))
        if action == 'refRemove':
            # The file stays in Higgsfield and on this computer. Only its use stops.
            job, removed = '', [*row['removed'], row['job']]
        else:
            if not row['removed']:
                raise ValueError('되돌릴 이미지가 없습니다.')
            job, removed = row['removed'][-1], row['removed'][:-1]
        _save(runner, name, job, removed)
        runner.tickets.clear()
    return dict(removed=len(removed), made=job)
