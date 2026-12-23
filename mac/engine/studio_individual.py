"""Inspect and publish the actual split files for either group verdict.

Progress is stored with the immutable job manifest, never in jobs.result. A cut
can be sent to an editor without authorizing a continuity reference or a render.
"""
from copy import deepcopy
import hashlib
import json
import math
from pathlib import Path
import shutil
import tempfile

import studio_media as media
import studio_quality as quality


MOTION_POLICY = 'physical-action-v1'


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def summary(state):
    cuts = state['cuts']
    def numbers(stage):
        return sorted(int(n) for n, record in cuts.items() if record['state'] == stage)
    return dict(total=len(cuts), delivered=numbers('delivered'), pending=numbers('passed'),
                checking=numbers('waiting'), held=numbers('held'),
                reasons={int(n): (record.get('error') or '개별 검수 보류')[:400]
                         for n, record in cuts.items() if record['state'] != 'delivered'
                         and (record['state'] == 'held' or record.get('error'))})


def _digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False,
                                     allow_nan=False).encode('utf8')).hexdigest()


def _binding(plan, state):
    # Exclude mutable progress and delivery metadata. A pass is reusable only
    # for this exact job, prompt, list of references, source and cut timing.
    fields = ('id','episode','limit','model','seconds','duration','shots','prompt','speakers',
              'target','fingerprint','corrected',
              'mediaIds','stageVersion','stageTags','characterTags','locationTags','prior','manualFirstSha')
    return _digest([state['scope'], state['job'], state['sha'], state['boundaries'],
                    {k:plan.get(k) for k in fields}, state['review']])


def _proof(state, number, review):
    # The neighboring files were also inspected for continuity.
    return _digest([MOTION_POLICY, state['binding'], state['hashes'], number, review])


def _motion_pass(review, numbers, boundaries, scope):
    if not quality.verified_pass(review, numbers, scope=scope) or review.get('retryable'):
        return False
    # Sampler times are in the group's timeline, rounded to four decimals.
    # An observation from an adjacent cut cannot prove this shot's action.
    for i, n in enumerate(numbers):
        times = review['checks'][f'SH{n:02d}']['times']
        if not (round(boundaries[i], 4) <= times[0] and times[-1] < round(boundaries[i+1], 4)):
            return False
    return True


def _confirmed(entry, state, i, number):
    review = entry.get('review')
    hashes = state.get('hashes', [])
    return (state.get('policy') == MOTION_POLICY and i < len(hashes)
            and entry.get('sha') == hashes[i] and isinstance(review, dict)
            and _motion_pass(review, [number], state['boundaries'][i:i+2], 'shot')
            and entry.get('proof') == _proof(state, number, review))


def _save(batch, plan, job):
    with batch.db.connect() as db:
        saved = db.execute("""UPDATE studio_review SET plan=? WHERE gid=? AND EXISTS
            (SELECT 1 FROM jobs WHERE gid=? AND job=? AND result IS NULL)""",
            (json.dumps(plan, ensure_ascii=False), plan['id'], plan['id'], job))
        _require(saved.rowcount == 1, '개별 검수 중 묶음 작업 ID가 변경됐습니다.')


def _directory(parent, name):
    folder = parent / name
    _require(folder.parent == parent and folder.resolve() == folder and not folder.is_symlink(),
             '검수 경로가 다른 위치를 가리킵니다.')
    folder.mkdir(exist_ok=True)
    return folder


def _verified(path, sha):
    _require(path.is_file() and not path.is_symlink() and path.resolve() == path
             and media._sha(path) == sha, f'{path.name} 검수 이후 파일이 달라졌습니다.')


def _deliver(batch, plan, state, clip, record, root):
    dest = clip if root is None else _directory(root, '개별검수') / clip.name
    sha = record['sha']
    if root is not None and not dest.exists():
        _verified(clip, sha)
        with tempfile.TemporaryDirectory(dir=root, prefix='.studio-cut-') as tmp:
            copy = Path(tmp) / clip.name
            shutil.copyfile(clip, copy)
            _verified(copy, sha)
            media._publish(copy, dest)
    _verified(dest, sha)
    target = batch.delivery.cut_folder(plan['episode'], create=not state.get('folder'))
    _require(target and state.get('folder', target) == target, '컷별영상 폴더가 변경됐습니다.')
    if 'folder' not in state:
        state['folder'] = target
        _save(batch, plan, state['job'])
    placed = batch.delivery.publish(target, dest, 'video', expected_sha=sha)
    _require(placed.get('id') and placed.get('placement_id') and placed.get('folder_id') == target,
             '전송한 개별 샷의 배치 ID가 확인되지 않았습니다.')
    record.update(state='delivered', media=placed['id'], placement=placed['placement_id'])
    record.pop('error', None)


def process(batch, plan, job, tmp, *, source=None, result=None, boundaries=None, images=None, previous=None):
    """A held group can release individual shots but never a continuity reference."""
    status, _, _ = _process(batch, plan, job, tmp, 'individual', source, result, boundaries, images, previous)
    return status


def process_passed(batch, plan, job, tmp, *, source, result, boundaries, images, previous):
    """The caller may finish a group only when every actual split has been delivered."""
    return _process(batch, plan, job, tmp, 'splitReview', source, result, boundaries, images, previous)


def _process(batch, plan, job, tmp, key, source, result, boundaries, images, previous):
    passed = key == 'splitReview'
    gid, shots = plan['id'], plan['shots']
    scope = batch.runner.scope
    output = batch.runner.output.resolve()
    media.output_paths(output, gid, shots)
    _require(gid.startswith('E' + plan['episode'] + '-S') and plan['limit'] in (30, 45)
             and f"-{plan['limit']}s-G" in gid and not plan.get('passedSha')
             and plan.get('heldJob', job) == job, '개별 검수의 승인 묶음 또는 버전 불일치')
    _require(('individual' if passed else 'splitReview') not in plan, '묶음 검수 단계가 서로 다릅니다.')
    state = plan.get(key)
    numbers = [s['num'] for s in shots]
    if state is None:
        _require(source and result and boundaries, '실제 샷 경계 또는 묶음 검수 근거가 누락됐습니다.')
        state = dict(job=job, scope=dict(scope), sha=media._sha(source), boundaries=list(boundaries),
                     review=deepcopy(result), cuts={str(n):dict(state='waiting') for n in numbers})
    _require(state['job'] == job and state['scope'] == scope and state['cuts'].keys() == {str(s['num']) for s in shots},
             '개별 검수의 프로젝트·작업 ID·샷 번호가 다릅니다.')
    if not passed and all(e['state'] in ('held','delivered') for e in state['cuts'].values()):
        return summary(state), None, []
    review = state['review']
    cuts = state['boundaries']
    _require((result is None or result == review) and (boundaries is None or list(boundaries) == cuts)
             and len(cuts) == len(shots) + 1
             and all(math.isfinite(a) and 0 <= a < b <= 47 for a,b in zip(cuts, cuts[1:])),
             '묶음 검수 근거 또는 분할 시간이 바뀌었습니다.')
    if passed:
        _require(_motion_pass(review, numbers, cuts, 'group'),
                 '묶음 검수 통과 근거가 누락됐습니다.')
    else:
        _require(review.get('verdict') in ('hold','repair') and review.get('issues'), '묶음 보류 근거가 없습니다.')
    blocked = review.get('blockedShots', [])
    _require(isinstance(blocked, list) and all(type(n) is int and n in numbers for n in blocked),
             '보류된 샷 번호를 확인할 수 없습니다.')
    binding = _binding(plan, state)
    _require(state.get('binding', binding) == binding, '프롬프트, 참조 또는 묶음 검수 기록이 바뀌었습니다.')
    for i, n in enumerate(numbers):
        entry = state['cuts'][str(n)]
        if passed and entry['state'] == 'delivered':
            _require('binding' in state and _confirmed(entry, state, i, n),
                     f'SH{n:02d} 기존 전달본의 검수 근거를 확인할 수 없습니다. 재전송하지 않습니다.')
        if entry['state'] in ('delivered', 'held'):
            continue
        if n in blocked:
            entry.update(state='held', error='묶음 검수에서 필수 동작 확인 불가 · ' +
                         ' / '.join(review.get('issues') or [])[:340])
        elif entry['state'] == 'passed' and ('binding' not in state or not _confirmed(entry, state, i, n)):
            # Prior builds may have left an approved but untransferred clip.
            entry.clear()
            entry['state'] = 'waiting'
        _require(entry['state'] in ('held','waiting','passed'), '알 수 없는 샷 검수 상태입니다.')
    state.update(policy=MOTION_POLICY, binding=binding)
    plan[key] = state
    _save(batch, plan, job)
    root = None if passed else _directory(output, f"{plan['episode']}_{plan['limit']}s_검수대기")
    folder = output if passed else _directory(root, gid + '_' + state['sha'][:12])
    original, clips = media.output_paths(folder, gid, shots)
    checking = summary(state)['checking']
    local = None
    if passed or checking:
        if source is None:
            if original.exists():
                source = original
            else:
                source = batch.fetch(job, tmp / (gid + '.mp4'))
                if plan.get('colorMatch', {}).get('applied'):
                    source = batch.match_for_review(plan, source, tmp, previous)
        _verified(source, state['sha'])
        if checking and images is None:
            images, previous = batch.recover_inputs(plan, tmp)
        local = batch.runner.process(source, folder, gid, shots, progress=batch.report)
        _require(local.get('audio') is True and local.get('sha256') == state['sha']
                 and [Path(c) for c in local['clips']] == clips and Path(local['original']) == original
                 and local.get('boundaries') == cuts, '검수 대상과 분할 결과가 일치하지 않습니다.')
        _verified(original, state['sha'])
        context = {k:v for k,v in plan.items() if k not in ('individual','splitReview')}
        context.update(_image_paths=images or {}, _previous_path=previous, _clip_paths=clips,
                       _boundaries=cuts, _cut_warnings=local.get('warnings', []))
        hashes = [media._sha(path) for path in clips]
        _require(state.get('hashes', hashes) == hashes, '개별 검수 중 분할 파일이 바뀌었습니다.')
        state['hashes'] = hashes
        _save(batch, plan, job)

    def visit(i):
        shot, clip = shots[i], clips[i]
        entry = state['cuts'][str(shot['num'])]
        label = f"{gid} SH{shot['num']:02d}"
        try:
            if entry['state'] == 'waiting':
                batch.runner.update(current=gid, message=label + ' 개별 검수')
                answer = quality.inspect_shot(clip, context, shot, review,
                                              start=cuts[i], end=cuts[i+1])
                if not isinstance(answer, dict):
                    answer = {}
                if not _motion_pass(answer, [shot['num']], cuts[i:i+2], 'shot'):
                    retry = answer.get('retryable') and shot['num'] not in answer.get('blockedShots', [])
                    entry.update(state='waiting' if retry else 'held',
                                 review=deepcopy(answer), sha=hashes[i],
                                 error=' / '.join(answer.get('issues') or ['분할본의 동작 검수 근거 부족'])[:400])
                    _save(batch, plan, job)
                    return
                for j in range(max(i-1, 0), min(i+2, len(clips))):
                    _verified(clips[j], hashes[j])
                entry.update(state='passed', sha=hashes[i], review=deepcopy(answer),
                             proof=_proof(state, shot['num'], answer))
                if answer.get('audioNotice'):
                    entry['audioNotice'] = answer['audioNotice']
                entry.pop('error', None)
                _save(batch, plan, job)
            if entry['state'] == 'passed':
                _require(_confirmed(entry, state, i, shot['num']) and _binding(plan, state) == binding,
                         '이전 개별 검수 근거가 현재 샷과 다릅니다.')
                batch.runner.update(current=gid, message=label + ' 개별 통과 · 컷별영상 전송')
                _deliver(batch, plan, state, clip, entry, root)
                _save(batch, plan, job)
        except (ValueError, OSError, RuntimeError) as exc:
            entry['error'] = type(exc).__name__ + ' · 개별 검수 또는 전송 재시도 필요'
            _save(batch, plan, job)

    for i in range(len(shots)):
        visit(i)
    # A connection fault on one shot cannot delay the remaining approved shots.
    for i, shot in enumerate(shots):
        if state['cuts'][str(shot['num'])]['state'] in ('waiting', 'passed'):
            visit(i)
    placements = [dict(id=record['media'], placement_id=record['placement'], folder_id=state['folder'])
                  for n in numbers if (record := state['cuts'][str(n)])['state'] == 'delivered']
    if passed and len(placements) == len(shots):
        # A long series of inspections can outlast a local edit. Never unlock
        # continuity from a changed original or mark replaced local cuts final.
        _verified(original, state['sha'])
        if source != original:
            _verified(source, state['sha'])
        for clip, sha in zip(clips, hashes):
            _verified(clip, sha)
    return summary(state), local, placements
