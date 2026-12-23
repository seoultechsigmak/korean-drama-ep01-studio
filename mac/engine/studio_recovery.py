"""One locally approved, immutable production run. No browser or MCP credentials."""
import hashlib
import json
import math
from pathlib import Path
import re
import tempfile
import time

from studio_media import _sha, output_paths
from studio_pipeline import video_settings


class PendingTransfer(RuntimeError):
    """A confirmed transport failure that can continue after a local restart."""


def _check(ok, message='저장된 승인 내용이 일치하지 않아 자동 진행을 중단했습니다.'):
    if not ok:
        raise ValueError(message)


def _json(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False)


def _digest(value):
    return hashlib.sha256(value.encode('utf8')).hexdigest()


def _pick(obj, keys):
    return {k: obj[k] for k in keys.split() if k in obj}


def _source(src, blobs):
    from studio_production import payload
    # Store the reviewed bytes of attachments and the pinned bytes of a read
    # from Assets. Never persist a browser attachment key or a signed URL.
    info = _pick(src, 'name sha kind length verifiedImage')
    if 'placement' in src:
        info['placement'] = src['placement'] and _pick(src['placement'], 'placement_id item_id folder_id type')
    if src.get('catalog'):
        info['catalog'] = _pick(src['catalog'], 'filename sha256 itemHash')
    if info['sha'] not in blobs:
        blobs[info['sha']] = payload(src)
    return info


def _pack(plans, assets, blobs):
    # Manual video references used to have the attachment handle as their
    # internal dictionary key. Give them a stable content-based key instead.
    mapping, saved = {}, {}
    for key, asset in assets.items():
        if asset['kind'] == 'video':
            mapped = 'video-' + asset['sha']
            saved[mapped] = _source(asset, blobs)
        else:
            mapped = asset['sha']
            _check(key == mapped and re.fullmatch('[0-9a-f]{64}', mapped))
            entry = _pick(asset, 'kind category label sha brief episode original voiceRoot sharedJob quoteCost')
            recipe = asset['recipe']
            entry['recipe'] = recipe and _pick(recipe, 'model aspect_ratio resolution count prompt format '
                                                      'voice_id voice_type')
            _check(entry['recipe'] == recipe)
            entry['source'] = asset['source'] and _source(asset['source'], blobs)
            saved[mapped] = entry
        mapping[key] = mapped
    stored = []
    for plan in plans:
        row = _pick(plan, 'id episode scene sequence limit model seconds duration prompt speakers '
                          'stageVersion stageTags fingerprint hashes motion previsAudit promptVersion finalPrompt attemptId')
        row['shots'] = [_pick(s, 'num start end') for s in plan['shots']]
        _check(row['shots'] == plan['shots'])
        row['refs'] = []
        for ref in plan['refs']:
            r = _pick(ref, 'role tag category prior realLocation castKey castSha256 inheritedMedia')
            if not r.get('prior') and not r.get('inheritedMedia'):
                r['asset'] = mapping[ref['asset']]
            row['refs'].append(r)
        stored.append(row)
    return stored, saved


def _output(runner):
    return _digest(str(runner.output.resolve(strict=True)))


def _previous(runner, plans, production=False):
    # A separately approved earlier group is outside this run's cost. Bind its
    # actual job and inspected original, not a path supplied by the browser.
    selected = {p['id'] for p in plans}
    prior = {r['prior'] for p in plans for r in p['refs'] if r.get('prior')} - selected
    records = runner.ledger.rows() if prior else {}
    saved = {}
    for gid in prior:
        row = records.get(gid)
        if production:
            from studio_episode_run import binding
            _check(row,'직전 영상 기록이 없습니다.')
            saved[gid] = binding(runner, row)
            continue
        _check(row and row['job'] and row['result'])
        result = json.loads(row['result'])
        path, _ = output_paths(runner.output, gid, json.loads(row['shots']))
        _check(result.get('reviewed') and result.get('delivered') == len(json.loads(row['shots']))
               and result['original'] == str(path) and not path.is_symlink()
               and _sha(path) == result['sha256'], '직전 묶음의 검수 원본이 바뀌었습니다.')
        saved[gid] = _digest(_json([row['job'], row['fingerprint'], result['sha256']]))
    return saved


def _verify(data, runner):
    from studio_production import EXT, group_id, cast_entry
    _check(data['scope'] == runner.scope and data['policy'] == runner.recovery_policy
           and data['output'] == _output(runner), '승인한 프로젝트, 저장소 또는 제작 설정이 다릅니다.')
    _check(set(data['scope']) == {'workspace_id','project_id'} and
           0 <= data['quoted'] <= data['cap'] and math.isfinite(data['cap']))
    for key, a in data['assets'].items():
        _check(key == ('video-' if a['kind']=='video' else '') + a['sha']
               and re.fullmatch('[0-9a-f]{64}', a['sha']))
        if a.get('voiceRoot'):
            _check(re.fullmatch(r'[\w-]{1,35}_[0-9a-f]{16}', a['voiceRoot']))
        src = a if a['kind']=='video' else a.get('source')
        if src:
            name = src['name']
            _check(re.fullmatch('[0-9a-f]{64}', src['sha']) and name and not name.startswith('.')
                   and not re.search(r'[\\/:\x00-\x1f]|^(?:con|prn|aux|nul|com\d|lpt\d)\.', name, re.I)
                   and Path(name).suffix.lower() in EXT[src['kind']])
    production = data.get('phase') == 'production'
    cache = {}
    for p in data['plans']:
        _check(p['id'] == group_id(p, p['sequence'], production=production) and p['episode'] == data['episode']
               and p['limit'] == data['seconds'] and p['model'] == video_settings(p['limit'])['model']
               and p['stageVersion'] == data['policy']['staging']
               and ('attemptId' not in p or production and re.fullmatch(re.escape(p['id'])+r'-R\d{2,}', p['attemptId'])))
        if production and p['limit'] == 45:
            _check(p.get('promptVersion') == 2 and 2 <= p['seconds'] <= 45)
            for r in p['refs']:
                if r.get('prior'):
                    _check(p['sequence'] > 1 and r['prior'] == group_id(p, p['sequence'] - 1, production=True))
        if data['policy'].get('preflight'):
            from studio_production import validate_motion
            validate_motion(dict(plans=[p], preflightPolicy=data['policy']['preflight'],
                                 motionPolicy=data['policy']['video'],
                                 layout='adaptive' if p.get('motion', {}).get('exception') else 'previous'))
        fingerprints = []
        for r in p['refs']:
            sha = r.get('prior') or r.get('inheritedMedia') or data['assets'][r['asset']]['sha']
            fingerprints.append((r['role'], sha))
            if r.get('castKey') and not r.get('prior'):
                src = data['assets'][r['asset']].get('source')
                if isinstance(src,dict) and src.get('catalog'):
                    _check(cast_entry(cache, r, r['role'])['sha256'] == src['sha'])
        check = [p['id'], p['prompt'], p['shots'], p['seconds'], fingerprints]
        _check(_digest(json.dumps(check, sort_keys=True)) == p['fingerprint'])


class ApprovedRun:
    """SQLite journal. Only Production.approve creates a run, never prepare or startup."""

    def __init__(self, runner, body, spent=0, epoch=0):
        self.runner = runner
        self.db = runner.ledger
        self.key = _digest(body)
        self.data = json.loads(body)
        self.spent = spent
        self.epoch = epoch

    @classmethod
    def capture(cls, runner, plans, assets, cap, quoted, *, prices=None, production=False):
        _check(not runner.ledger.path.is_symlink())
        blobs = {}
        stored, media = _pack(plans, assets, blobs)
        data = dict(scope=runner.scope, policy=runner.recovery_policy, output=_output(runner),
                    approved=time.time_ns(), episode=plans[0]['episode'], seconds=plans[0]['limit'],
                    plans=stored, assets=media, cap=cap, quoted=quoted, previous=_previous(runner, stored, production))
        if runner.recovery_policy.get('version') == 2:
            _check(prices and set(prices)=={p['id'] for p in stored}
                   and all(math.isfinite(c) and c>=0 for c in prices.values()))
            data.update(phase='production' if production else 'references', prices=prices)
        _verify(data, runner)
        with runner.ledger.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            db.execute('''CREATE TABLE IF NOT EXISTS studio_runs(
                digest TEXT PRIMARY KEY, body TEXT, state TEXT, cap REAL, spent REAL, epoch INTEGER)''')
            db.execute('''CREATE TABLE IF NOT EXISTS studio_inputs(
                sha TEXT PRIMARY KEY, content BLOB NOT NULL)''')
            _check(not db.execute("SELECT 1 FROM studio_runs WHERE state IN ('active','review')").fetchone(),
                   '진행 중인 승인 실행이 있습니다. 기존 작업을 먼저 이어받으세요.')
            data['task_base'] = db.execute('SELECT coalesce(max(rowid),0) FROM studio_tasks').fetchone()[0]
            body = _json(data)
            _check(not re.search(r'(?i)https?://|data:[^;]+;base64,|bearer\s+[\w.-]+|'
                                 r'(?:api[_-]?key|access[_-]?token|password)\s*[:=]|\bsk-[\w-]{18,}', body),
                   '승인 데이터의 외부 주소 또는 인증 정보를 제거해 주세요.')
            run = cls(runner, body)
            for asset in run.data['assets'].values():
                src = asset if asset['kind']=='video' else asset.get('source')
                if src:
                    src['source'] = blobs[src['sha']]
            db.execute("INSERT INTO studio_runs VALUES (?,?,'active',?,0,0)", (run.key, body, cap))
            db.executemany('INSERT INTO studio_inputs VALUES (?,?)', blobs.items())
        return run

    def claim_video(self, plan, price, manifest, *, existing_job=None):
        """One durable transaction before submitting. Neither debit nor claim can be orphaned."""
        total = round(self.spent + price, 6)
        gid = plan.get('attemptId', plan['id'])
        _check(self.data.get('phase') == 'production' and math.isfinite(price)
               and 0 <= price <= self.data['prices'][plan['id']] and total <= self.data['cap'],
               '승인한 영상별 비용 또는 총액을 초과했습니다.')
        with self.db.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            self.db.claim(plan, price, manifest, connection=db)
            if existing_job is not None:
                _check(price == 0)
                bound = db.execute("""UPDATE jobs SET job=? WHERE gid=? AND job IS NULL
                      AND NOT EXISTS (SELECT 1 FROM jobs WHERE job=?)""",
                      (existing_job, gid, existing_job))
                _check(bound.rowcount == 1, '이미 다른 묶음에 연결된 원본입니다.')
                db.execute("UPDATE studio_review SET stage='회수 대기' WHERE gid=?", (gid,))
            changed = db.execute("""UPDATE studio_runs SET spent=?
                       WHERE digest=? AND state='active' AND epoch=? AND spent=? AND cap>=?""",
                       (total, self.key, self.epoch, self.spent, total))
            _check(changed.rowcount == 1, '실행 기록이나 비용이 변경돼 제출하지 않았습니다.')
        self.spent = total
        return total

    def charge(self, price, total):
        # Before a paid request, durably reserve exactly once. A crash between
        # this point and a confirmed claim cannot silently free this balance.
        _check(math.isfinite(price) and price >= 0 and round(self.spent + price, 6) == total
               and total <= self.data['cap'])
        with self.db.connect() as db:
            changed = db.execute("""UPDATE studio_runs SET spent=?
                        WHERE digest=? AND state='active' AND epoch=? AND spent=? AND cap>=?""",
                        (total, self.key, self.epoch, self.spent, total))
            _check(changed.rowcount == 1, '다른 실행이 비용을 예약했거나 기존 승인이 만료되었습니다.')
        self.spent = total

    def finish(self, state):
        # Keep only the receipt after completion or a substantive hold.
        with self.db.connect() as db:
            changed = db.execute("""UPDATE studio_runs SET state=?,body=NULL
                WHERE digest=? AND state='active' AND epoch=?""", (state, self.key, self.epoch))
            if changed.rowcount == 1:
                db.execute('DELETE FROM studio_inputs')

    @classmethod
    def load(cls, runner, episode=None, seconds=None):
        if not runner.scope or not runner.ledger.path.is_file():
            return None
        _check(not runner.ledger.path.is_symlink())
        with runner.ledger.connect() as db:
            if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_runs'").fetchone():
                return None
            rows = db.execute("SELECT * FROM studio_runs WHERE state='active'").fetchall()
            if not rows:
                return None
            _check(len(rows) == 1)
            row = rows[0]
            _check(row['digest'] == _digest(row['body']))
            run = cls(runner, row['body'], row['spent'], row['epoch'])
            data = run.data
            if seconds is not None and seconds != data['seconds']:
                return None
            if episode and (episode, seconds) != (data['episode'], data['seconds']):
                return None
            _check(row['cap'] == data['cap'] and 0 <= run.spent <= row['cap'])
            _verify(data, runner)
            scope = (data['episode'], data['seconds'])
            _check(runner.credit_caps.get(scope, data['cap']) >= data['cap'],
                   '실행기 상한이 승인된 실행보다 작습니다. 자동으로 한도를 늘리지 않습니다.')
            for asset in data['assets'].values():
                src = asset if asset['kind']=='video' else asset.get('source')
                if not src:
                    continue
                result = db.execute('SELECT content FROM studio_inputs WHERE sha=?', (src['sha'],)).fetchone()
                _check(result and hashlib.sha256(result[0]).hexdigest() == src['sha'],
                       '이전 승인에 연결된 첨부 내용이 바뀌었습니다.')
                src['source'] = result[0]
            # Three unattended crashes remain the limit. A supervised repair is
            # tied to this exact receipt, epoch and charged amount. It never
            # creates an approval, waives review or resets the epoch counter.
            repaired = False
            if run.epoch >= 3 and db.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_verified_repair'").fetchone():
                repaired = bool(db.execute(
                    "SELECT 1 FROM studio_verified_repair WHERE digest=? AND epoch=? AND spent=? AND length(reason)>0",
                    (run.key, run.epoch, run.spent)).fetchone())
            if run.epoch >= 3 and not repaired:
                # A fourth hard shutdown must not leave an unclaimable active
                # entry that prevents all future, independently approved work.
                run.finish('held')
                raise ValueError('자동 복구 횟수를 초과했습니다. 진행 내역을 확인하세요.')
            changed = db.execute("""UPDATE studio_runs SET epoch=epoch+1
                WHERE digest=? AND state='active' AND epoch=? AND spent=?""", (run.key, run.epoch, run.spent))
            _check(changed.rowcount == 1)
            run.epoch += 1
        return run

    def transfer_interrupted(self, reason):
        # Pipeline.collect marks every exception as held. Only the caller's
        # verified transport failure, never a QC decision, may leave that state.
        with self.db.connect() as db:
            for plan in self.data['plans']:
                db.execute("""UPDATE studio_review SET stage='전송 대기' WHERE gid=?
                              AND stage='보류' AND note=?""", (plan['id'], reason[:2000]))

    def remaining(self, batch):
        """Reconcile every payment, including terminal holds, before continuing."""
        from studio_production import legacy_id
        plans = self.data['plans']
        production = self.data.get('phase') == 'production'
        from studio_episode_run import submitted
        _check(_previous(self.runner, plans, production) == self.data['previous'])
        records = self.db.rows()
        if production and self.data['seconds'] == 45:
            from studio_episode_run import check_legacy_wan
            check_legacy_wan(self.runner, plans, records)
        tasks = self.db.execute('SELECT kind,job,price FROM studio_tasks WHERE rowid>?', (self.data['task_base'],))
        _check(all(t['job'] for t in tasks), '미확정 에셋 또는 수정 요청이 있어 재제출하지 않습니다.')
        known = sum(t['price'] for t in tasks if t['kind'] != 'video')
        wait, todo, held, seen = None, [], {}, set()
        slots = getattr(batch, 'render_slots', 1)
        # Production uses one queue for both recovered IDs and newly approved
        # work, even for a single scene. Never submit the inflight prefix again.
        parallel = production or slots >= 2
        inflight, unfinished = {}, set()
        for p in plans:
            gid = p['id']
            old = legacy_id(gid)
            _check(old == gid or old not in records)
            row = submitted(p, records)   # An earlier version is not this run's payment.
            if p['scene'] in held:
                # A successor cannot have been submitted using an unpassed clip.
                _check(not row, '검수 보류 이후 같은 씬에 제출 기록이 있습니다.')
                continue
            if not row:
                unfinished.add(p['scene'])
                todo.append(p)
                continue
            # A scene is always a strict prefix of passed jobs followed by at
            # most one confirmed render. The serial runner has one global prefix.
            ordered = p['scene'] not in unfinished if parallel else not todo and wait is None
            unknown = production and not (row['job'] or '').strip() and not row['result']
            _check(ordered and (unknown or (isinstance(row['job'], str) and row['job'].strip()
                   and row['job'] not in seen)) and row['fingerprint'] == p['fingerprint'],
                   '이미 제출된 영상의 ID 또는 승인 기록이 불확실해 다시 제출하지 않습니다.')
            if not unknown:
                seen.add(row['job'])
            known += row['price']  # includes completed video edits
            saved = self.db.execute('SELECT plan,stage,note FROM studio_review WHERE gid=?', (row.get('storage_gid',gid),))
            _check(len(saved) == 1)
            manifest = json.loads(saved[0]['plan'])
            if production:
                _check(manifest.get('production') is True and manifest.get('scope') == self.runner.scope
                       and manifest.get('promptVersion', 1) == p.get('promptVersion', 1))
            _check(all(manifest[k] == p[k] for k in
                       ('id','episode','shots','limit','model','seconds','duration','prompt','stageVersion','stageTags')))
            _check(manifest.get('finalPrompt') == p.get('finalPrompt'))
            _check(manifest['prior'] == next((r['prior'] for r in p['refs'] if r.get('prior')), None)
                   and [r['role'] for r in manifest['mediaIds']] == [r['role'] for r in p['refs']]
                   and json.loads(row['hashes']) == p['hashes'])
            if unknown:
                held[p['scene']] = '제출 응답이 없어 이 씬의 후보 영상을 확인해 주세요.'
                continue
            if production and not row['result'] and saved[0]['stage'] == '생성 거절':
                held[p['scene']] = '생성이 거절되었습니다. 자동으로 다시 제출하지 않습니다.'
                continue
            if saved[0]['stage'] == '씬 검수 보류':
                note = saved[0]['note']
                _check(not row['result'] and not manifest.get('passedSha')
                       and manifest.get('heldJob') == row['job'] and isinstance(note, str) and note.strip(),
                       '씬 검수 보류의 작업 ID 또는 사유를 확인할 수 없습니다.')
                held[p['scene']] = note.strip()
                continue
            _check('heldJob' not in manifest and (production or saved[0]['stage'] != '보류'),
                   '보류된 영상을 임의로 통과시키지 않습니다.')
            if row['result']:
                if production:
                    from studio_episode_run import source
                    source(self.runner,row,p)
                    continue
                result = json.loads(row['result'])
                path, clips = output_paths(self.runner.output, gid, p['shots'])
                _check(result.get('reviewed') and result.get('delivered') == len(clips)
                       and result['original'] == str(path) and not path.is_symlink()
                       and _sha(path) == result['sha256'] == manifest['passedSha'],
                       '완료된 원본 또는 컷 전달 기록이 일치하지 않습니다.')
            elif parallel:
                _check(len(inflight) < min(3, slots), '진행 중인 영상 수가 동시 렌더 한도를 초과했습니다.')
                unfinished.add(p['scene'])
                inflight[gid] = manifest, row['job']
                todo.append(p)
            else:
                wait = manifest, row['job']
        # Optional offline reconciliation. A verified refund is specific to
        # one failed original ID. Never infer credits just from a failed job.
        if self.db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_refunds_applied'"):
            refunds = self.db.execute('SELECT gid,job,amount FROM studio_refunds_applied WHERE digest=?', (self.key,))
            credited = set()
            for refund in refunds:
                gid, job, amount = refund['gid'], refund['job'], refund['amount']
                row = records.get(gid)
                _check(job not in credited and job in seen and row and row['job']==job and not row['result']
                       and amount==row['price'] and amount>0 and
                       any(p['id']==gid and p['scene'] in held for p in plans),
                       '환불 기록과 보류된 원본이 일치하지 않습니다.')
                _check(self.db.execute('''SELECT 1 FROM studio_refund_replacements WHERE digest=? AND gid=?
                    AND original=? AND returned=? AND outcome='nsfw' AND job IS NOT NULL AND trim(job)<>'' AND job<>original''',
                    (self.key, gid, job, amount)), '원격 반환 내역을 확인할 수 없습니다.')
                credited.add(job)
                known -= amount
        _check(round(known, 6) == self.spent, '비용 예약과 제출 기록이 달라 중복 결제를 막았습니다.')
        batch.held_scenes = held
        if parallel:
            # Publish only after all IDs, dependencies and costs reconcile.
            # The scheduler will collect these jobs instead of submitting them.
            batch.inflight = inflight
            return todo
        if wait:
            with tempfile.TemporaryDirectory(dir=self.runner.output, prefix='.studio-retry-') as tmp:
                batch.collect(*wait, Path(tmp))
        # Re-inspection of the one confirmed, unfinished job can itself hold a scene.
        return [p for p in todo if p['scene'] not in batch.held_scenes]
