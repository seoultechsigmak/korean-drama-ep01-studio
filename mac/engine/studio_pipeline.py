"""Approved episode runs. All generation goes through an exact quote and a durable claim."""
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import tempfile

import studio_media as media
import studio_quality as quality
import studio_individual as individual
from studio_delivery import Delivery

VOICE_SAMPLE = '안녕하세요. 오늘 수업이 끝나면 학교 앞 카페에서 만나요. 잠깐 이야기할 시간이 있어요?'
IMAGE = dict(model='seedream_5_5', resolution='1k', count=1)
PROP_IMAGE = dict(model='nano_banana_3', resolution='1k', aspect_ratio='1:1', count=1)
CATEGORIES = {'character', 'location', 'prop', 'voice', 'etc'}


def ensure(ok, message):
    if not ok:
        raise ValueError(message)


def video_settings(limit):
    # Muse's published schema has native audio and 720p, with no resolution or audio toggle.
    if limit == 30:
        return dict(model='muse_video_2_0', mode='generate', aspect_ratio='16:9', count=1)
    ensure(limit == 45, '생성 길이를 확인하세요.')
    return dict(model='happy_wan', mode='generate', aspect_ratio='16:9',
                resolution='720p', generate_audio=True, count=1)


def digest(values):
    return hashlib.sha256(json.dumps(values, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def reference_aliases_only(kind, params, result):
    """The quote uses internal names for the same ordered MCP references."""
    changes = result.get('adjustments')
    if not changes:
        return True
    if not isinstance(changes, dict) or not result.get('quote_ref'):
        return False
    roles = {('image', 'seedream_5_5'): ('image',),
             ('image', 'nano_banana_3'): ('image',),
             ('video', 'muse_video_2_0'): ('image', 'video', 'audio'),
             ('video', 'happy_wan'): ('image', 'video', 'audio')}.get((kind, params.get('model')), ())
    media = params.get('medias') or []
    for field, change in changes.items():
        match = re.fullmatch(r'medias\[([0-9]{1,3})\]\.role', field)
        if not match or int(match[1]) >= len(media) or not isinstance(change, dict):
            return False
        requested = media[int(match[1])].get('role')
        if (requested not in roles or change.get('requested') != requested
                or change.get('used') != requested + '_references'):
            return False
    return True


def generation_only(kind, params):
    if kind == 'video':
        ensure(params.get('mode') == 'generate' and 'ref' not in params,
               '유료 영상 수정은 금지되어 있습니다. 영상은 로컬에서만 보정하세요.')


def estimate(hf, kind, params):
    generation_only(kind, params)
    args = {'params': params}
    if kind == 'audio':
        args['context'] = '제작실에서 선택한 목소리의 참조 음성 비용을 확인합니다.'
    result = hf.call('estimate_' + kind + '_cost', args)
    ensure(reference_aliases_only(kind, params, result), '힉스필드가 생성 설정을 변경했습니다. 설정을 다시 검토하세요.')
    cost = result.get('cost') or {}
    value = cost.get('credits_exact', cost.get('credits'))
    ensure(type(value) in (float, int) and math.isfinite(value) and value >= 0, '비용을 확인할 수 없습니다.')
    return value, result.get('quote_ref')


def submit(hf, kind, params, ref):
    generation_only(kind, params)
    try:
        reply = hf.call('generate_' + kind, {'params': {'ref': ref} if ref else params})
        jobs = reply.get('results') or []
        ensure(isinstance(jobs, list) and len(jobs) == 1 and isinstance(jobs[0], dict)
               and isinstance(jobs[0].get('id'), str) and jobs[0]['id'].strip()
               and jobs[0]['id'] == jobs[0]['id'].strip(), '작업 ID를 확인할 수 없습니다.')
    except Exception as exc:
        raise RuntimeError('제출 결과가 불확실합니다. 중복 결제를 막기 위해 재제출을 잠갔습니다. 힉스필드에서 확인하세요. ' +
                           (str(exc) if isinstance(exc, RuntimeError) else '')) from None
    return jobs[0]


def voice_options(hf):
    seen, rows = set(), []
    args = {'size': 50}
    while True:
        data = hf.call('list_voices', args.copy())
        for v in data.get('voices', []):
            if v.get('voice_id') and v.get('voice_type') in ('preset', 'element'):
                rows.append({k: v[k] for k in ('name', 'voice_type', 'voice_id')})
        if not data.get('has_more'):
            return rows
        cursor = data.get('next_cursor')
        ensure(cursor and cursor not in seen, '목소리 목록을 읽지 못했습니다.')
        seen.add(cursor)
        args['cursor'] = cursor


def prop_recipe(label, brief, title):
    """Keep scenes, owners and cast direction out of the isolated product shot."""
    from studio_production import MAIN_VOICES
    # Older clients appended the scene to the default brief and requested a single collage.
    brief = brief.removesuffix(' · ' + title).strip()
    name, _, details = label.partition('·')
    ensure(not any(re.search(r'소품\s*시트|\bprops?\s*sheet\b', s, re.I) for s in (label, brief))
           and not re.search(r'[,，、+;/]', name),
           '묶음 소품 시트는 자동 생성하지 않습니다. 제작실을 새로고침하고 소품을 한 개씩 확인하세요.')
    owners = sorted(MAIN_VOICES | {'엠마'}, key=len, reverse=True)
    subject = re.sub(r'^(?:' + '|'.join(map(re.escape, owners)) + r')의?\s+', '', name.strip())
    ensure(subject, '소품 이름이 필요합니다.')
    directions = brief.removeprefix(label).strip(' ·') if brief else ''
    spec = ' · '.join(part for part in (subject, details.strip(), directions) if part)
    return dict(PROP_IMAGE, prompt=(
        'Square 1:1 studio product photograph of exactly one object in a single view. '
        'Center the entire object with clear margins, accurate shape, proportions, color, surface texture '
        'and materials, soft diffuse light and a subtle contact shadow on a seamless plain neutral gray background. '
        'No scenery, people, hands, other objects, multiple views, collages, logos, watermarks, captions or text. '
        'Only explicitly required markings may appear, exactly as specified on the object. '
        'Required portraits or printed content must stay strictly within the specified photograph, print or screen. '
        'Names indicate ownership only. Never depict the owner or print a name unless a marking is explicitly required. '
        'Object specification: ' + spec))


def register(assets, p, r, source, *, voice_actor=None):
    """Derive recipe and destination from typed controls. No browser paths, jobs or arbitrary model ids."""
    kind, label = r['role'], str(r.get('label') or r['tag'])[:350]
    category = 'voice' if kind == 'audio' else r.get('category', 'etc')
    ensure(category in CATEGORIES and (category == 'voice') == (kind == 'audio'), '에셋 종류를 확인하세요.')
    who = str(r.get('character') or '').strip()[:80]
    title = str(p.get('sceneTitle') or ('S#' + str(p['scene'])))[:180]
    brief = str(r.get('brief') or '').strip()
    ensure(len(brief) <= 1500, '에셋 설명은 1,500자 이내로 입력하세요.')
    # These are approved inputs, even when a visual direction was entered beside the reference.
    original = 'previs' if r.get('previsSheet') is True else 'location' if r.get('realLocation') is True else None
    ensure(not original or (kind == 'image' and source and source.get('verifiedImage')),
           '실제 장소와 구도표는 검증한 원본 이미지가 필요합니다.')
    # A catalog entry binds both models to exactly the same approved original.
    # Descriptive text is not a request to redraw the character.
    if source and source.get('catalog') and (kind == 'audio' or r.get('regenerate') is not True):
        original = 'cast'
    if category == 'prop' and source:
        # Default labels from either generation of the editor are not editing instructions.
        edited = r.get('regenerate') is True or brief not in ('', label, label + ' · ' + title)
        if r.get('attachment') or not edited:
            original = 'prop'
    make = not original and (not source or (not r.get('attachment') and kind == 'image'
                              and (brief or r.get('regenerate') is True)))
    recipe = None
    voice_root = None
    if kind == 'audio' and make:
        voice = r.get('voice') or {}
        ensure(voice.get('voice_type') in ('preset', 'element') and voice.get('voice_id'),
               f'{who or label} 음성 파일 또는 힉스필드 목소리를 선택하세요.')
        recipe = dict(model='seed_audio', count=1, format='wav', prompt=VOICE_SAMPLE,
                      voice_id=voice['voice_id'], voice_type=voice['voice_type'])
        if voice_actor:
            # Keep the user's selected preset private. Different actors and different choices
            # get distinct names even when a newly generated WAV has the same name upstream.
            actor = re.sub(r'[^\w가-힣-]', '_', voice_actor)[:35]
            voice_root = actor + '_' + digest([voice_actor, recipe])[:16]
    elif make and category == 'prop':
        recipe = prop_recipe(label, brief, title)
    elif make:
        if category == 'character':
            description = (f'{who or label}. One adult character in the approved wardrobe for this episode. '
                           'Preserve identity, face, age, hairstyle and body proportions of any supplied portrait. '
                           'Place full-body wardrobe views on the left and one clear unobstructed face close-up '
                           'on the right, on a neutral background. Use the right portrait for facial identity. '
                           'Follow the episode wardrobe notes exactly. Do not include bystanders.')
        else:
            description = (f'{title}. {label}. '
                           'Create a physically plausible location reference. Match the time, lighting and spatial layout. '
                           'For a start frame, include the described actors at their opening marks.')
        # New named characters with the same description can be reused in later episodes.
        # Generic roles are scene-specific and must never conflate unrelated staff.
        context = f', episode {p["episode"]}'
        if category == 'character' and not source and who:
            context = (context + ', ' + title) if who in ('직원', '점원', '학생', '손님', '남자', '여자') else ''
        recipe = dict(IMAGE, aspect_ratio='16:9', prompt=(
            f'Korean live-action university drama{context}. Photographic production reference. '
            f'{description} No decorative typography or watermarks. Direction: {brief or "Match the established production design."}'))
    base = source['sha'] if source else ''
    key = digest([kind, category, base, recipe, original or voice_root]
                 if original or voice_root else [kind, category, base, recipe])
    skip = r.get('skipJobs') if recipe else None
    if skip:
        # A removed picture is never offered again. The next one is a separate purchase.
        key = digest([key, 'again', len(skip)])
    if key not in assets:
        assets[key] = dict(kind=kind, category=category, label=who or label, source=source,
                           sha=key, recipe=recipe, brief=brief, episode=p['episode'], original=original)
        if voice_root:
            assets[key]['voiceRoot'] = voice_root
        if skip:
            assets[key]['skipJobs'] = skip
        if recipe and r.get('keepJob'):
            assets[key]['keepJob'] = r['keepJob']
    return key


def check_pass(result, label):
    if result.get('verdict') != 'pass':
        raise ValueError(f'{label} 검수 보류 · ' + ' / '.join(result.get('issues') or ['추가 확인 필요']))


def check_catalog_portrait(db, scope, path, entry):
    """Cache only a completed visual check of the exact catalog original and its role.
    The live project placement, approved hash and downloaded file are still checked on every run.
    """
    label = entry['filename']
    sha = hashlib.sha256(path.read_bytes()).hexdigest()
    ensure(sha == entry['sha256'], f'{label} 캐릭터시트 원본이 달라졌습니다.')
    desc = (f'{label} · 승인된 공용 캐릭터시트 원본. 다중 구도와 문자는 의도된 표시다. '
            '이 원본은 얼굴·체형·기본 의상을 식별하는 자료다. 전신도는 서로 다른 예시 포즈이며 연속 장면이 아니다. '
            '탈착 가능한 가방·스트랩이나 손에 든 소품은 기본 의상이 아니므로 전신도 사이에 유무가 달라도 정상이다. '
            '별도 소품 착용을 추정하지 않는다. 가방 자체가 인체나 기본 의상의 판독을 방해하는지 확인하고, '
            '오른쪽 얼굴과 전신의 신체 구조, 기본 의상에 실제 결함이 있는 경우 보고한다.')
    key = digest([scope['workspace_id'], scope['project_id'], sha, desc,
                  quality._INSTRUCTION, quality._CAST_SHEET])
    db.execute('CREATE TABLE IF NOT EXISTS studio_portrait_pass(ident TEXT PRIMARY KEY)')
    if db.execute('SELECT ident FROM studio_portrait_pass WHERE ident=?', (key,)):
        return
    check_pass(quality.inspect_image(path, desc, character_sheet=True), label)
    ensure(hashlib.sha256(path.read_bytes()).hexdigest() == sha, f'{label} 검수 도중 원본이 바뀌었습니다.')
    db.execute('INSERT OR IGNORE INTO studio_portrait_pass(ident) VALUES(?)', (key,))


class Pipeline:
    def __init__(self, runner, hf, limit=0):
        self.runner = runner
        self.hf = hf
        self.db = runner.ledger
        self.delivery = Delivery(hf, runner.scope, self.db.path)
        self.cap, self.spent = limit, 0
        self.production = False
        self.ready, self.folders = {}, {}
        self.db.execute('''CREATE TABLE IF NOT EXISTS studio_tasks(
            ident TEXT PRIMARY KEY,kind TEXT,price REAL,job TEXT,passed INTEGER DEFAULT 0)''')
        self.db.execute('''CREATE TABLE IF NOT EXISTS studio_review(
            gid TEXT PRIMARY KEY,plan TEXT,stage TEXT,note TEXT)''')

    def report(self, message):
        self.runner.update(message=message)

    def task(self, key):
        rows = self.db.execute('SELECT * FROM studio_tasks WHERE ident=?', (key,))
        ensure(not rows or rows[0]['job'], '이전 생성 응답이 불확실합니다. 중복 제출을 중단했습니다.')
        return rows[0] if rows else None

    def reserve(self, price):
        # The reservation marks the start of a submission. Finish any in-flight job.
        if hasattr(self.runner, 'checkpoint'):
            self.runner.checkpoint()
        total = round(self.spent + price, 6)
        ensure(total <= self.cap, '참조·이미지 수정을 포함한 비용이 승인 상한을 초과해 제출을 멈췄습니다.')
        hook = getattr(self, 'record_reservation', None)
        if hook:
            hook(price, total)
        self.spent = total

    def paid(self, key, kind, params, *, quote=None):
        ensure(kind in ('image', 'audio'), '유료 영상 수정은 금지되어 있습니다. 이 경로는 이미지와 음성 전용입니다.')
        old = self.task(key)
        if old:
            return old['job']
        price, ref = quote if quote is not None else estimate(self.hf, kind, params)
        self.reserve(price)
        try:
            self.db.execute('INSERT INTO studio_tasks(ident,kind,price) VALUES (?,?,?)', (key, kind, price))
        except sqlite3.IntegrityError:
            raise ValueError('이미 제출한 에셋 또는 수정 작업입니다.') from None
        item = submit(self.hf, kind, params, ref)
        self.db.execute('UPDATE studio_tasks SET job=? WHERE ident=?', (item['id'], key))
        self.runner.update(cost=self.spent)
        ensure(item.get('folder_id') in (None, params.get('folder_id')) or not params.get('folder_id'),
               '에셋의 생성 폴더가 달라 중단했습니다.')
        return item['id']

    def reuse_voices(self, assets):
        from studio_production import duration
        for a in assets.values():
            if a.get('voiceRoot') and not a['source']:
                shared = self.delivery.shared_voice(a['voiceRoot'])
                if shared:
                    duration(shared['source'], 'audio')
                    a.update(source=shared, original='cast', recipe=None)

    def preview(self, assets, ep):
        if not self.production:
            quality.check_ready()
            self.delivery.cut_folder(ep, create=False)
        self.reuse_voices(assets)
        pairs = None
        rows, estimates, checked = [], {}, {}
        for a in assets.values():
            if a['kind'] == 'video':
                continue
            recipe, cat = a['recipe'], a['category']
            if cat not in checked:
                checked[cat] = self.delivery.asset_folder(cat, create=False)
            old = self.task(a['sha']) if recipe else None
            if self.production and recipe and not old and a['kind']=='image' and checked[cat]:
                source = a.get('source')
                original = ((source or {}).get('placement') or {}).get('item_id')
                if original or not source:
                    old = self.shared_image(checked[cat], a, original)
                    if old:
                        a['sharedJob'] = old
            price = 0
            if recipe and not old:
                if a['kind'] == 'audio':
                    if pairs is None:
                        pairs = {(x['voice_type'], x['voice_id']) for x in voice_options(self.hf)}
                    ensure((recipe['voice_type'], recipe['voice_id']) in pairs, '선택한 음성을 찾을 수 없습니다.')
                    price = estimate(self.hf, 'audio', recipe)[0]
                else:
                    settings = {key: recipe[key] for key in ('model', 'resolution', 'aspect_ratio', 'count')}
                    signature = tuple(settings.values())
                    if signature not in estimates:
                        estimates[signature] = estimate(self.hf, 'image', settings)[0]
                    price = estimates[signature]
            if self.production:
                a['quoteCost'] = price
                a['state'] = ('ready' if not recipe or a.get('sharedJob') or old and old['passed']
                              else 'check' if old else 'missing')
                if recipe and a['state'] == 'ready':
                    a['madeJob'] = a.get('sharedJob') or old['job']
            description = {'previs':'프리비즈 구도표 원본 사용', 'location':'실제 장소 사진 원본 사용',
                           'prop':'등록한 소품 원본 사용'}.get(a.get('original'))
            if a.get('original') == 'cast':
                source = a['source']
                description = source['name'] + (' · 힉스필드 원본 일치' if source.get('placement')
                                                else ' · 승인 후 공용 원본 업로드')
            rows.append(dict(key=a['sha'], state=a.get('state'), previs=a.get('original') == 'previs',
                             label=a['label'] + (' v3' if a.get('voiceRoot') else ''),
                             kind=a['kind'], category=cat, cost=price,
                             action='재사용' if old or not recipe else '생성',
                             prompt=recipe['prompt'] if recipe else description or '검토한 파일 사용'))
        return rows

    def shared_image(self, folder, asset, original):
        skip = asset.get('skipJobs') or []
        if '' in skip:
            return None  # The removed job is unknown, so a match by prompt could be that same picture.
        return self.delivery.image_job(folder, asset['recipe'], original, skip, asset.get('keepJob'))

    def fetch(self, job, path):
        from studio_production import wait_result
        try:
            url = wait_result(self.hf, job, self.report)
        except (LookupError, TypeError, AttributeError):
            raise RuntimeError('영상 조회 응답을 확인할 수 없습니다.') from None
        media._download(url, path)
        return path

    def prepare_cast(self, assets, tmp):
        """Verify every approved portrait/voice before the first paid generation."""
        from studio_production import payload, duration
        bound = {}
        for a in assets.values():
            source = a.get('source')
            if not isinstance(source, dict) or not source.get('catalog') or source['sha'] in bound:
                continue
            category = a['category']
            self.report(f'Assets · {source["name"]} 공용 원본 확인')
            if category not in self.folders:
                self.folders[category] = self.delivery.asset_folder(category, create=not source['placement'])
            folder = self.folders[category]
            path = tmp / source['name']
            path.write_bytes(payload(source))
            if source['kind'] == 'image' and not self.production:
                check_catalog_portrait(self.db, self.runner.scope, path, source['catalog'])
            elif source['kind'] != 'image':
                duration(path, 'audio')
            if source['placement']:
                ident = self.delivery.reuse_cast(folder, source)
            else:
                ident = self.delivery.publish(folder, path, source['kind'])['id']
            bound[source['sha']] = (ident, path)
        return bound

    @staticmethod
    def board_notes(plans):
        # Pass only the approved edit cue for the matching board, never an episode-wide exception.
        notes = {}
        for p in plans:
            for line in p.get('prompt','').splitlines():
                if not re.search(r'(?i)cut to black|fade to black|암전|블랙아웃', line):
                    continue
                if not re.search(r'(?i)post[- ]?edit|post[- ]?production|후반|후편집', line):
                    continue
                if re.search(r'(?i)do not|no cut|금지|하지 않', line):
                    continue
                for ref in p.get('refs',[]):
                    if (ref.get('asset') and ref.get('category')=='etc' and ref['role']=='image'
                            and ref.get('tag') in p.get('stageTags', [])):
                        notes[ref['asset']] = (' 이 묶음 끝의 후편집용 암전 칸은 의도된 표시다. '
                            '암전 직전까지 실제 촬영 컷의 구도와 인물을 검수한다. '
                            '생성 영상은 마지막 구도를 유지하며 암전은 후편집에서 추가한다. '
                            '승인된 편집 지시 · ' + line[:320])
        return notes

    def inspect_boards_and_locations(self, assets, tmp):
        # Only immutable pre-approved image inputs may run in parallel.
        # Paid calls, repairs, delivery and continuity still run in order.
        from concurrent.futures import ThreadPoolExecutor
        from studio_production import payload
        items = [(key, item) for key, item in assets.items()
                 if item.get('original') in ('previs', 'location') and item['kind']=='image']
        if items:
            self.db.execute('CREATE TABLE IF NOT EXISTS studio_board_pass(ident TEXT PRIMARY KEY)')
        def review(pair):
            key, item = pair
            source = item['source']
            path = tmp / ('check_' + source['sha'] + '_' + key[:16] + Path(source['name']).suffix)
            path.write_bytes(payload(source))
            if item['original']=='previs':
                desc = ('승인된 프리비즈 구도표 원본이다. 도식 인물, 다중 컷 격자선, 구도 번호와 문자는 의도된 '
                        '표시다. 실사 품질 대신 컷별 인물 배치와 구도의 판독 가능 여부를 확인한다. ' + item['label'])
            else:
                desc = '승인된 실제 장소 사진 원본이다. 기존 간판이나 표시는 허용하고 공간 구조를 확인한다. ' + item['label']
            if item['original']=='previs':
                desc += getattr(self, '_board_notes', {}).get(key, '')
            sha = source['sha']
            ensure(media._sha(path)==sha, '검수할 원본 해시가 다릅니다.')
            ident = digest([self.runner.scope, key, sha, desc, quality._INSTRUCTION])
            if self.db.execute('SELECT 1 FROM studio_board_pass WHERE ident=?', (ident,)):
                return key, dict(verdict='pass'), sha
            result = quality.inspect_image(path,desc, None, character_sheet=False,prop_photo=False)
            if result.get('verdict')=='pass' and media._sha(path)==sha:
                self.db.execute('INSERT OR IGNORE INTO studio_board_pass VALUES(?)', (ident,))
            return key, result, source['sha']
        checks = {}
        if items:
            with ThreadPoolExecutor(max_workers=3) as pool:
                for i,(key,result,sha) in enumerate(pool.map(review,items), 1):
                    check_pass(result, assets[key]['label'])
                    checks[key]=(result,sha)
                    self.report(f'장소 사진과 구도표 검수 {i}/{len(items)}')
        return checks

    def prepare_assets(self, assets, tmp):
        from studio_production import payload, upload, duration
        # Another computer may have finished a voice between quote and approval.
        self.reuse_voices(assets)
        bound = self.prepare_cast(assets, tmp)
        checked = {} if self.production else self.inspect_boards_and_locations(assets, tmp)
        for key, a in assets.items():
            if a['kind'] == 'video':
                path = tmp / (a['sha'] + Path(a['name']).suffix.lower())
                path.write_bytes(payload(a))
                self.ready[key] = (upload(self.hf, self.runner.scope, a), path)
                continue
            cat, kind, source, recipe = a['category'], a['kind'], a['source'], a['recipe']
            original = a.get('original')
            if original == 'cast':
                self.ready[key] = bound[source['sha']]
                continue
            remote = original == 'location' and source.get('placement')
            self.report(f'{a["label"]} 준비 중')
            if source:
                data = payload(source)
            if cat not in self.folders:
                self.folders[cat] = self.delivery.asset_folder(cat, create=not remote)
            folder = self.folders[cat]
            ident = None
            revision = digest([key, 'image-fix'])
            fixed = self.task(revision) if kind=='image' and not original else None
            if fixed:
                ident = fixed['job']
                path = self.fetch(ident, tmp / (revision + '.png'))
            elif recipe:
                params = dict(recipe)
                shared = None
                if source and not self.task(key):
                    if source.get('catalog'):
                        shared = bound[source['sha']][0]
                    params['medias'] = [dict(role='image', value=shared or upload(self.hf, self.runner.scope, source))]
                if self.production and kind=='image' and (not source or shared) and not self.task(key):
                    ident = self.shared_image(folder, a, shared)
                    ensure(not a.get('sharedJob') or a['sharedJob'] == ident,
                           '견적에 사용한 참조 이미지가 변경되었습니다. 중복 결제를 막았습니다.')
                elif cat == 'character' and (not source or shared) and not self.task(key):
                    ident = self.delivery.character_job(folder, recipe, shared)
                if not ident:
                    quote = None
                    if self.production and not self.task(key):
                        quote = estimate(self.hf, kind, params)
                        ensure(quote[0] <= a['quoteCost'], '자료 비용이 견적보다 높습니다. 추가 결제를 중단했습니다.')
                    ident = self.paid(key, kind, params, quote=quote)
                path = self.fetch(ident, tmp / (key + ('.png' if kind == 'image' else '.wav')))
            else:
                suffix = Path(source['name']).suffix.lower()
                stem = re.sub(r'[^\w가-힣.-]', '_', a['label'])[:50]
                version = '_v3' if cat == 'voice' and suffix == '.wav' else ''
                path = tmp / f'{stem}_{key[:12]}{version}{suffix}'
                path.write_bytes(data)
            if kind == 'audio':
                duration(path, 'audio')
            elif self.production:
                # Check bytes and decodability only. Artistic choices are made by
                # the user in the review page. This path never buys an image edit.
                from studio_production import verify_reference
                if not (source and source.get('verifiedImage') and not recipe):
                    verify_reference(dict(name=path.name,source=path,sha=media._sha(path)),False)
            else:
                desc = recipe['prompt'] if recipe else a['label'] + ' · ' + a['brief']
                if original == 'previs':
                    desc = ('승인된 프리비즈 구도표 원본이다. 도식 인물, 다중 컷 격자선, 구도 번호와 문자는 의도된 '
                            '표시다. 실사 품질 대신 컷별 인물 배치와 구도의 판독 가능 여부를 확인한다. ' + a['label'])
                elif original == 'location':
                    desc = '승인된 실제 장소 사진 원본이다. 기존 간판이나 표시는 허용하고 공간 구조를 확인한다. ' + a['label']
                comparison = data if recipe and source else None
                checks = dict(character_sheet=cat == 'character', prop_photo=cat == 'prop' and not original)
                if key in checked:
                    review, sha = checked[key]
                    ensure(sha == media._sha(path), '검수한 장소 사진 또는 구도표가 달라졌습니다.')
                else:
                    review = quality.inspect_image(path, desc, comparison, **checks)
                if not original and not fixed and review.get('verdict') == 'repair' and review.get('correction'):
                    self.report('이미지 오류 수정 및 재검수 · ' + a['label'])
                    raw = ident or upload(self.hf, self.runner.scope, source)
                    if checks['prop_photo']:
                        settings = PROP_IMAGE
                        instruction = ('Correct the supplied product photo. Preserve the specified object only. '
                                       'Remove unwanted logos, text, surroundings and extra objects. ')
                    else:
                        settings = dict(IMAGE, aspect_ratio='16:9')
                        instruction = 'Correct only the visual defects in the supplied image. Preserve identity and layout. '
                    ident = self.paid(revision, 'image', dict(settings,
                        medias=[dict(role='image',value=raw)],
                        prompt=instruction + desc + '\nCorrection: ' + review['correction'][:2000]))
                    path = self.fetch(ident, tmp / (revision + '.png'))
                    review = quality.inspect_image(path, desc, comparison, **checks)
                check_pass(review, a['label'])
            if remote:
                ident = self.delivery.reuse_location(folder, source)
            elif a.get('voiceRoot'):
                # Only the validated, named WAV is delivered to 4. Voice.
                named = tmp / f'{a["voiceRoot"]}_{media._sha(path)[:16]}_v3.wav'
                named.write_bytes(path.read_bytes())
                placed = self.delivery.publish(folder, named, 'audio')
                self.db.execute('UPDATE studio_tasks SET passed=1 WHERE job=?', (ident,))
                ident, path = placed['id'], named
            elif ident:
                self.delivery.attach_job(folder, ident)
                self.db.execute('UPDATE studio_tasks SET passed=1 WHERE job=?', (ident,))
            else:
                ident = self.delivery.publish(folder, path, kind)['id']
            self.ready[key] = (ident, path)

    def references(self, plan):
        medias, images, prior = [], {}, None
        for r in plan['refs']:
            if self.production and r.get('inheritedMedia'):
                value = r['inheritedMedia']
            elif self.production and r.get('prior'):
                from studio_episode_run import source
                record = self.db.rows().get(r['prior'])
                ensure(record, '직전 영상 기록을 찾을 수 없습니다.')
                original = source(self.runner, record)
                value, prior = original['job'], Path(original['original'])
            elif r.get('prior'):
                record = self.db.rows().get(r['prior'])
                ensure(record and record.get('job') and record.get('result'),
                       '직전 묶음 전체의 검수가 끝나지 않았습니다. 개별 전달 샷은 참조하지 않습니다.')
                previous = json.loads(record['result'])
                value = record['job']
                prior = Path(previous['original'])
                ensure(previous.get('reviewed') and previous.get('delivered') == len(json.loads(record['shots']))
                       and prior.is_file() and not prior.is_symlink() and media._sha(prior)==previous.get('sha256'),
                       '직전 검수본의 상태 또는 원본 해시를 확인하지 못했습니다.')
            else:
                value, path = self.ready[r['asset']]
                if r['role'] == 'image':
                    images[r['tag']] = path
                if r['role'] == 'video':
                    prior = path
            medias.append({'role': r['role'], 'value': value})
        return medias, images, prior


    def recover_inputs(self, p, tmp):
        # Only immutable placement identifiers are kept in SQLite. Resolve fresh download links on recovery.
        previous = None
        if p.get('prior'):
            row = self.db.rows().get(p['prior'])
            ensure(row and row['result'], '직전 검수본 이력을 확인하세요.')
            prior = json.loads(row['result'])
            previous = Path(prior['original'])
            ensure(prior.get('reviewed') and prior.get('delivered') == len(json.loads(row['shots']))
                   and previous.is_file() and not previous.is_symlink() and media._sha(previous)==prior['sha256'],
                   '이전 검수본이 이동하거나 바뀌었습니다.')
        elif p.get('manualFirstSha'):
            previous = self._manual_first(p)
        images = {}
        for i, ref in enumerate((m for m in p['mediaIds'] if m['role']=='image'),1):
            rows = self.db.execute('SELECT * FROM studio_delivery WHERE source_id=? AND workspace=? AND project=?',
                                   (ref['value'], self.runner.scope['workspace_id'], self.runner.scope['project_id']))
            ensure(rows and rows[0]['placement_id'], '검수용 이미지 업로드 기록을 찾을 수 없습니다.')
            item = rows[0]
            path = tmp / f'reference{i}.png'
            if item['source_type']=='job':
                self.fetch(ref['value'], path)
            else:
                info = self.hf.call('get_project_asset_details',
                                    dict(self.runner.scope, placement_ids=[item['placement_id']]))
                details = info.get('details') or []
                ensure(len(details)==1 and details[0].get('placement_id')==item['placement_id']
                       and details[0].get('item_id')==ref['value'] and details[0].get('folder_id')==item['folder'],
                       '검수용 원본의 배치가 다릅니다.')
                media._download(details[0]['file']['url'], path)
                ensure(media._sha(path)==item['sha'], '검수용 이미지가 바뀌었습니다.')
            images['@IMAGE'+str(i)] = path
        return images, previous

    def stage(self, gid, stage, note=''):
        self.db.execute('UPDATE studio_review SET stage=?,note=? WHERE gid=?', (stage, note[:2000], gid))
        self.runner.update(current=gid, message=stage)

    def isolate_review(self, p, job, reason):
        """Only isolate an actual QC decision after a confirmed submission. Never swallow transfer or payment errors."""
        if not getattr(self, 'scene_by_id', None):
            return False
        gid = p['id']
        scene = self.scene_by_id[gid]
        ensure(bool(job) and reason.strip() and not p.get('passedSha'), '검수 보류할 영상 이력이 일치하지 않습니다.')
        p['heldJob'] = job
        with self.db.connect() as db:
            updated = db.execute("""UPDATE studio_review SET plan=?,stage='씬 검수 보류',note=?
                WHERE gid=? AND EXISTS (SELECT 1 FROM jobs WHERE gid=? AND job=? AND result IS NULL)""",
                (json.dumps(p), reason[:2000], gid, gid, job))
            ensure(updated.rowcount == 1, '검수 영상 ID를 확인하지 못했습니다.')
        self.held_scenes[scene] = reason[:2000]
        self.runner.update(current=gid, message=f'S#{scene} 검수 보류 · 독립 씬 계속 진행')
        return True


    def _color_store(self, plan, source, sha, name):
        """Keep the exact downloaded source or an explicitly attached G01, never overwrite it."""
        root = self.runner.output.resolve()
        folder = individual._directory(root, f"{plan['episode']}_{plan['limit']}s_검수대기")
        dest = individual._directory(folder, '색보정') / name
        if not dest.exists():
            # Both the input and output live on the selected local drive. Preserve source
            # even when the drive needs the exclusive-rename fallback.
            import shutil
            with tempfile.TemporaryDirectory(dir=folder) as tmp:
                staged = Path(tmp) / 'original.mp4'
                shutil.copyfile(source, staged)
                media._publish(staged, dest)
        individual._verified(dest, sha)
        return dest

    def _manual_first(self, p):
        sha = p['manualFirstSha']
        ensure(p['id'].endswith('-G02') and re.fullmatch(r'[a-f0-9]{64}', sha),
               '첫 검수 영상의 저장 이력이 다릅니다.')
        media.output_paths(self.runner.output, p['id'], p['shots'])
        root = self.runner.output.resolve() / f"{p['episode']}_{p['limit']}s_검수대기"
        path = root / '색보정' / f"{p['id'][:-2]}01_{sha[:16]}_기준.mp4"
        individual._verified(path, sha)
        return path

    def _first_master(self, p, first, sequence, previous):
        """Never use a G02/G03 as the colour reference for the next group."""
        from studio_production import legacy_id
        records = self.db.rows()
        row = records.get(first) or records.get(legacy_id(first))
        if row:
            info = json.loads(row.get('result') or '{}')
            if not (row.get('job') and info.get('reviewed') and info.get('sha256')):
                return None, None
            path = Path(info['original'])
            expected, _ = media.output_paths(self.runner.output, row['gid'], json.loads(row['shots']))
            if path != expected:
                return None, None
            individual._verified(path, info['sha256'])
            return path, info['sha256']
        # A user can start at G02 by attaching the reviewed first group on a new PC.
        if sequence == 2 and not p.get('prior') and p.get('manualFirstSha'):
            sha = p['manualFirstSha']
            if previous is not None:
                individual._verified(previous, sha)
            return self._manual_first(p), sha
        if sequence > 2:
            second = first[:-2] + '02'
            saved = records.get(second) or records.get(legacy_id(second)) or {}
            data = json.loads(saved.get('result') or '{}')
            info = data.get('colorMatch', {})
            sha = info.get('anchorSha')
            if data.get('reviewed') and info.get('anchor') == first and sha and re.fullmatch('[a-f0-9]{64}',sha):
                root = self.runner.output.resolve() / f"{p['episode']}_{p['limit']}s_검수대기"
                path = root / '색보정' / f'{first}_{sha[:16]}_기준.mp4'
                individual._verified(path, sha)
                return path, sha
        return None, None

    def match_for_review(self, p, source, tmp, previous):
        """Match before GPT review and splitting. Reusing a verified clip never re-grades it."""
        from studio_color import match_video
        gid = p['id']
        prefix, suffix = gid.rsplit('-G', 1)
        first = prefix + '-G01'
        if int(suffix) == 1:
            p['colorMatch'] = dict(applied=False, anchor=gid, reason='씬의 첫 영상 · 색상 기준 원본 유지')
            return source
        media.output_paths(self.runner.output, gid, p['shots'])
        old = p.get('colorMatch')
        if old is None and ('passedSha' in p or 'individual' in p):
            return source  # previously reviewed before local matching was introduced
        original = media._sha(source)
        if old:
            ensure(old['sourceSha'] == original, '색보정 전 영상의 해시가 다릅니다.')
            if not old.get('applied'):
                return source
            candidates = [media.output_paths(self.runner.output, gid, p['shots'])[0]]
            if 'individual' in p:
                root = self.runner.output.resolve() / f"{p['episode']}_{p['limit']}s_검수대기"
                candidates.append(media.output_paths(root / (gid + '_' + old['masterSha'][:12]), gid, p['shots'])[0])
            for candidate in candidates:
                if candidate.is_file():
                    individual._verified(candidate, old['masterSha'])
                    return candidate
        self.stage(gid, '로컬 색보정 · 같은 씬 첫 영상과 비교')
        info = dict(anchor=first, sourceSha=original, applied=False)
        ref, sha = self._first_master(p, first, int(suffix), previous)
        if ref is None:
            ensure(not old, '검수한 색보정 기준 영상을 찾을 수 없습니다.')
            p['colorMatch'] = dict(info, warning=True, reason='같은 씬·버전의 첫 검수 영상이 없어 원본을 유지했습니다.')
            return source
        ensure(not old or old['anchorSha'] == sha, '이전에 사용한 첫 검수 영상이 바뀌었습니다.')
        dest = tmp / (gid + '_matched.mp4')
        boundaries = [s['start'] for s in p['shots']] + [p['shots'][-1]['end']]
        report = match_video(ref, source, dest, boundaries=boundaries)
        report.pop('path', None)
        info.update(report, anchorSha=sha)
        if info['applied']:
            ensure(dest.is_file() and not dest.is_symlink(), '색보정 검수본이 없습니다.')
            info['masterSha'] = media._sha(dest)
            ensure(not old or info['masterSha'] == old['masterSha'], '기존 검수본과 재현한 색보정 결과가 다릅니다.')
            raw = self._color_store(p, source, original, f'{gid}_{original[:16]}_힉스필드원본.mp4')
            info['rawOriginal'] = str(raw)
        else:
            ensure(not old, '이전에 검수한 색보정본을 재현하지 못했습니다.')
            info['warning'] = 'adjustment' not in report or any(
                v != (1 if k == 'saturation' else 0) for k,v in report.get('adjustment', {}).items())
        p['colorMatch'] = info
        return dest if info['applied'] else source

    def held_cuts(self, p, job, tmp, reason, **inputs):
        """A group hold remains terminal for continuity, even if every individual shot passes."""
        gid = p['id']
        if p.get('individual') or (len(p['shots']) > 1 and inputs.get('boundaries')):
            try:
                status = individual.process(self, p, job, tmp, **inputs)
                reason = (f"개별 전달 {len(status['delivered'])}/{status['total']}샷 · "
                          f"전송 대기 {len(status['pending'])}샷 · 검수 대기 {len(status['checking'])}샷 · " + reason)
            except (ValueError, RuntimeError, OSError) as exc:
                reason = f'개별 검수 준비 보류({type(exc).__name__}) · ' + reason
        elif p['shots']:
            # A single blocked shot or an unverified split has no individual files
            # to report. Still list every affected ID so it cannot look delivered.
            ids = ', '.join(f"SH{s['num']:02d}" for s in p['shots'])
            reason = f'{ids} 미전달 · ' + reason
        if not self.isolate_review(p, job, reason):
            # A single-scene batch or an explicit resume must also stop its successors.
            raise ValueError(f'{gid} 검수 보류 · {reason}')

    def collect(self, p, job, tmp, images=None, previous=None):
        """Store the master for production, retaining the old verdict path for legacy receipts."""
        gid, shots = p['id'], p['shots']
        try:
            if p.get('production'):
                from studio_episode_run import collect
                return collect(self, p, job, tmp)
            if 'individual' in p:
                saved = p['individual']
                return self.held_cuts(p, job, tmp, ' / '.join(saved['review']['issues']))
            saved = p.get('splitReview')
            ensure('heldJob' not in p or saved and p['heldJob']==job,
                   '검수 보류된 묶음은 다시 제출하지 않습니다.')
            self.stage(gid, '분할 검수 이어받기' if saved else '원본 다운로드 및 GPT 검수')
            tmp = Path(tempfile.mkdtemp(dir=tmp, prefix='collect-'+digest([gid,job])[:12]+'-'))
            path = None
            boundaries = None
            def review(source):
                nonlocal boundaries
                boundaries = None
                context = {k: v for k,v in p.items() if not k.startswith('_')}
                context.update(_image_paths=images or {}, _previous_path=previous)
                try:
                    context.update(media.inspect_boundaries(source, shots))
                    boundaries = context.get('_boundaries')
                except ValueError as exc:
                    return dict(verdict='repair', issues=[str(exc)],
                                correction='Restore the required shot boundaries and duration. '+str(exc))
                return quality.inspect_video(source, context)
            numbers = [s['num'] for s in shots]
            if saved:
                # Retry only unfinished checks/deliveries. process_passed rechecks the
                # binding, actual master/clip hashes and all stored inspection evidence.
                ensure(saved.get('policy') == individual.MOTION_POLICY and saved.get('job') == job
                       and saved.get('sha') == p.get('passedSha',saved.get('sha')),
                       '이전 묶음 검수 근거를 현재 작업과 대조할 수 없습니다.')
                p.pop('passedSha', None)
                result, boundaries = saved['review'], saved['boundaries']
            else:
                path = self.fetch(job, tmp / (gid + '.mp4'))
                if images is None:
                    images, previous = self.recover_inputs(p, tmp)
                path = self.match_for_review(p, path, tmp, previous)
                # Old builds only checked the full file. Its SHA alone cannot release a shot.
                if p.get('passedSha'):
                    ensure(media._sha(path)==p['passedSha'], '이전에 검수한 원본과 다운로드 파일이 다릅니다.')
                    p.pop('passedSha')
                result = review(path)
                if result.get('verdict') in ('hold', 'repair') and result.get('issues'):
                    label = '로컬 보정 필요' if result['verdict']=='repair' else '검수 보류'
                    return self.held_cuts(p, job, tmp, label + ' · ' + ' / '.join(result['issues']),
                                          source=path, result=result, boundaries=boundaries,
                                          images=images, previous=previous)
            ensure(boundaries and quality.verified_pass(result, numbers, scope='group'),
                   '샷 경계 또는 묶음 검수 근거가 불완전합니다. 전달을 보류합니다.')
            self.stage(gid, '샷 분리 및 전달 파일별 동작 검수')
            status, local, placements = individual.process_passed(
                self, p, job, tmp, source=path, result=result, boundaries=boundaries,
                images=images, previous=previous)
            if status['held']:
                reason = ' · '.join(f"SH{n:02d} 보류 {status['reasons'].get(n,'')}" for n in status['held'])
                if self.isolate_review(p, job, reason):
                    return
                raise ValueError(f'{gid} 검수 보류 · {reason}')
            ensure(not p.get('heldJob') and len(placements) == len(shots) == len(status['delivered']),
                   '개별 검수 또는 전송을 완료하지 못했습니다. 진행 내역에서 나머지만 이어받으세요.')
            p['passedSha'] = p['splitReview']['sha']
            self.db.execute('UPDATE studio_review SET plan=? WHERE gid=?', (json.dumps(p), gid))
            notice = result.get('audioNotice') or next((v['audioNotice'] for v in p['splitReview']['cuts'].values()
                                                       if v.get('audioNotice')), '')
            local.update(reviewed=True, corrected=p.get('corrected', False), cutFolder=placements[0]['folder_id'],
                         delivered=len(placements), placements=placements, model=p['model'],
                         motionPolicy=individual.MOTION_POLICY, audioNotice=notice)
            if 'colorMatch' in p:
                local['colorMatch'] = p['colorMatch']
                if p['colorMatch'].get('rawOriginal'):
                    local['rawOriginal'] = p['colorMatch']['rawOriginal']
            self.db.finished(gid, local)
            self.stage(gid, '검수 및 컷별영상 업로드 완료')
            with self.runner.lock:
                self.runner.state['completed'].append(gid)
        except (RuntimeError, ValueError, OSError) as exc:
            # Only a confirmed terminal status permits an explicit new attempt.
            rejected = re.fullmatch(
                r'생성 상태 (?:nsfw|ip_detected|failed|canceled) · 힉스필드에서 확인하세요\. 자동 재생성하지 않습니다\.', str(exc))
            if p.get('production'):
                self.stage(p.get('attemptId', gid), '생성 거절' if rejected else '회수 대기', str(exc))
                raise
            if rejected and not p.get('passedSha') and self.isolate_review(p, job, str(exc)):
                return
            if p.get('heldJob') == job:
                # A manual delivery retry cannot turn a terminal scene hold into an unknown job.
                self.stage(gid, '씬 검수 보류', str(exc))
            else:
                self.stage(gid, '보류', str(exc))
            raise

    def _poll(self, query):
        """A failed batch lookup says nothing about any one job. Read each ID separately."""
        def read(jobs, timeout):
            reply = self.hf.call('jobs_wait', dict(jobs=jobs, timeout_seconds=timeout))
            ids = {j['job_id'] for j in jobs}
            rows = reply.get('jobs') if isinstance(reply, dict) else None
            ensure(isinstance(rows, list) and len(rows) == len(ids)
                   and all(isinstance(j, dict) and isinstance(j.get('job_id'), str)
                           and isinstance(j.get('status'), str) and j['status'] for j in rows)
                   and {j.get('job_id') for j in rows} == ids, '진행 영상 ID를 확인하지 못했습니다.')
            return reply
        try:
            return read(query, 15)
        except (RuntimeError, ValueError, OSError):
            if not getattr(self, 'production', False):
                raise
        rows = []
        for item in query:
            job = item['job_id']
            try:
                rows.extend(read([dict(index=0, job_id=job)], 1)['jobs'])
            except (RuntimeError, ValueError, OSError):
                # Let collect perform one authoritative single-job lookup and
                # retain its actual error. This path never re-submits anything.
                rows.append(dict(job_id=job, status='lookup_failed'))
        return dict(jobs=rows)

    def next_finished(self, active):
        """Poll only known job IDs; a slow earlier render must not hold the other scenes."""
        import time
        ids = [item[2] for item in active]
        ensure(1 <= len(ids) <= 3 and len(set(ids)) == len(ids), '중복된 렌더 요청 ID가 있습니다.')
        query = [dict(index=i,job_id=job) for i,job in enumerate(ids)]
        deadline = time.monotonic() + 3*3600
        while time.monotonic() < deadline:
            reply = self._poll(query)
            statuses = {j['job_id']:j for j in reply['jobs']}
            for i,job in enumerate(ids):
                row = statuses[job]
                if row.get('status') in ('failed','canceled','nsfw','ip_detected','completed'):
                    return i
                if getattr(self, 'production', False) and row['status']=='lookup_failed' and not row.get('retryable'):
                    return i
                ensure(row.get('status')!='lookup_failed' or row.get('retryable'), '진행 영상을 조회할 수 없습니다.')
            if getattr(self, 'production', False) and (reply.get('aborted') or reply.get('all_terminal')):
                return 0  # Fall back to single-job verification in collect.
            ensure(not reply.get('aborted') and not reply.get('all_terminal'), '렌더 조회가 중단됐습니다.')
            self.runner.update(current=active[0][0]['id'], message='힉스필드 생성 대기 · ' +
                ' / '.join('S#'+str(item[0]['scene'])+' '+str(statuses[item[2]]['status']) for item in active))
            time.sleep(max(2,min(30,reply.get('poll_after_seconds') or 3)))
        raise RuntimeError('대기 시간이 지났습니다. 진행 내역에서 같은 작업을 이어받으세요.')

    def process_queue(self, plans, enqueue, tmp):
        """One ledger writer. Only distinct scenes can render concurrently on Higgsfield."""
        slots = getattr(self, 'render_slots', 1)
        pending = dict(getattr(self, 'inflight', {}))
        production = getattr(self, 'production', False)
        held = self.held_scenes = getattr(self, 'held_scenes', {})
        waiting = [p for p in plans if p['id'] not in pending]
        active, broken = [], set()
        def stopped(p):
            # Without an attached film a clip does not depend on the one before it.
            if production and not (p['id'] in broken or any(r.get('prior') in broken for r in p['refs'])):
                return False
            if production:
                broken.add(p['id'])
            return p['scene'] in held
        for p in plans:
            if p['id'] in pending:
                manifest, job = pending.pop(p['id'])
                ensure(p['scene'] not in held and job and manifest['id']==p['id']
                       and not any(row[0]['scene']==p['scene'] for row in active),
                       '진행 중인 씬 또는 기존 제출 정보가 일치하지 않습니다.')
                active.append((p, manifest, job, None, None))
        ensure(not pending and len(active) <= slots, '기존 제출 목록과 승인 범위가 다릅니다.')
        while active or waiting:
            waiting = [p for p in waiting if not stopped(p)]
            while len(active) < slots:
                rendering = {row[0]['scene'] for row in active}
                index = next((i for i,p in enumerate(waiting) if p['scene'] not in rendering and not stopped(p)), None)
                if index is None:
                    break
                if active and getattr(getattr(self, 'runner', None), 'state', {}).get('control') in ('pause','cancel'):
                    break
                p = waiting.pop(index)
                result = enqueue(p)
                if result is None and production and p['scene'] in held:
                    broken.add(p['id'])
                    waiting = [p for p in waiting if not stopped(p)]
                    continue
                active.append((p, *result))
            if not active:
                break
            index = self.next_finished(active) if getattr(self, 'wait_for_any', False) and len(active)>1 else 0
            p, manifest, job, images, prior = active.pop(index)
            try:
                self.collect(manifest, job, tmp, images, prior)
            except (RuntimeError, ValueError, OSError) as exc:
                if not production or not manifest.get('production'):
                    raise
                held[p['scene']] = str(exc)[:2000]
                broken.add(p['id'])
                continue
            if slots > 1:
                ensure(p['scene'] in held or self.db.rows().get(p['id'], {}).get('result'),
                       '앞 묶음의 검수 또는 전달이 완료되지 않았습니다.')

    def run(self, plans, assets):
        from studio_production import folder, check_disk, available_output
        locations = {}
        def check(p):
            check_disk(self.runner.output)
            available_output(self.runner.output, p)
        for plan in plans:
            if plan['id'] not in getattr(self, 'inflight', {}):
                check(plan)
        if not self.production:
            quality.check_ready()
        with tempfile.TemporaryDirectory(dir=self.runner.output, prefix='.studio-review-') as temp:
            tmp = Path(temp)
            self._board_notes = self.board_notes(plans)
            receipt = getattr(self, 'reference_run', None)
            if receipt is not None:
                from studio_references import freeze, restore_ready
                if receipt.data['phase'] == 'references':
                    self.prepare_assets(assets, tmp)
                    if hasattr(self.runner, 'checkpoint'):
                        self.runner.checkpoint()
                    freeze(receipt, self)
                    return
                if receipt.data['phase']=='production':
                    ensure(self.production, '제작 승인 경로를 확인하세요.')
                    self.prepare_assets(assets, tmp)
                else:
                    restore_ready(receipt, self, tmp)
            else:
                ensure((getattr(self.runner,'recovery_policy',None) or {}).get('version') != 2,
                       '먼저 레퍼런스를 준비하고 영상 제작을 승인하세요.')
                self.prepare_assets(assets, tmp)
            root = folder(self.hf, self.runner.scope, plans[0]['episode'] + '화', create=True)
            def enqueue(p):
                check(p)
                gid = p['id']
                storage = p.get('attemptId', gid)
                self.runner.update(current=gid, message='씬 폴더와 최종 견적 확인 중')
                scene = 'S#' + str(p['scene'])
                try:
                    if scene not in locations:
                        locations[scene] = folder(self.hf, self.runner.scope, scene, root, create=True)
                    target = locations[scene]
                    ensure(target, '씬 폴더가 없습니다.')
                    refs, images, prior = self.references(p)
                    args = dict(video_settings(p['limit']), prompt=p.get('finalPrompt') or p['prompt'], duration=p['seconds'],
                                folder_id=target, medias=refs)
                    price, ref = estimate(self.hf, 'video', args)
                except (RuntimeError, ValueError, OSError) as exc:
                    if not self.production:
                        raise
                    self.held_scenes[p['scene']] = '제출 전 확인 실패 · ' + str(exc)[:1900]
                    return None
                if self.production:
                    if price > receipt.data['prices'][gid]:
                        self.held_scenes[p['scene']] = '영상 가격이 견적보다 높아 제출하지 않았습니다. 비용을 다시 확인하세요.'
                        return None
                check(p)
                # Save only trusted generation settings for recovery, never browser file handles.
                manifest = {k:p[k] for k in ('id','episode','shots','limit','model','seconds','duration','prompt')}
                if self.production:
                    manifest.update(production=True, scope=self.runner.scope)
                if storage != gid:
                    manifest['attemptId'] = storage
                if 'finalPrompt' in p:
                    manifest['finalPrompt'] = p['finalPrompt']
                if 'promptVersion' in p:
                    manifest['promptVersion'] = p['promptVersion']
                if p.get('motion'):
                    manifest['motion'] = p['motion']
                manifest['characterTags'] = [r['tag'] for r in p['refs']
                                             if r['role'] == 'image' and r.get('category') == 'character']
                manifest.update(prior=next((r.get('prior') for r in p['refs'] if r.get('prior')), None),
                                target=target, mediaIds=refs, speakers=p.get('speakers', []), corrected=False)
                if gid.endswith('-G02') and not manifest['prior'] and prior is not None:
                    sha = manifest['manualFirstSha'] = media._sha(prior)
                    prior = self._color_store(p, prior, sha, f'{gid[:-2]}01_{sha[:16]}_기준.mp4')
                if p.get('stageVersion'):
                    manifest.update(stageVersion=p['stageVersion'], stageTags=p['stageTags'],
                                    locationTags=[r['tag'] for r in p['refs'] if r.get('realLocation') is True])
                if self.production:
                    from studio_rescue import find_existing, label_new
                    self.runner.checkpoint()
                    try:
                        # A film already linked here is an earlier version, never the one being made.
                        used = () if storage == gid else {r['job'] for r in self.db.execute('SELECT job FROM jobs WHERE job IS NOT NULL')}
                        existing = find_existing(self.hf, self.runner.scope, target, p['model'], storage, args['prompt'], skip=used)
                    except (RuntimeError, ValueError, OSError, LookupError, TypeError, AttributeError) as exc:
                        self.held_scenes[p['scene']] = '중복 확인 실패 · ' + str(exc)[:500]
                        return None
                    self.runner.checkpoint()
                    if existing:
                        manifest['remoteReuse'] = True
                        self.spent = receipt.claim_video(p, 0, manifest, existing_job=existing)
                        self.runner.update(cost=self.spent, message='씬 폴더에 있는 영상 연결 중')
                        return manifest, existing, images, prior
                    self.spent = receipt.claim_video(p, price, manifest)
                    self.runner.update(cost=self.spent)
                else:
                    # Older, already-approved video receipts also use this queue.
                    if receipt is not None and receipt.data.get('phase') == 'video':
                        from studio_rescue import find_existing
                        existing = find_existing(self.hf, self.runner.scope, target, p['model'], gid, args['prompt'])
                        if existing:
                            with self.db.connect() as db:
                                db.execute('BEGIN IMMEDIATE')
                                ensure(not db.execute('SELECT 1 FROM jobs WHERE job=?',(existing,)).fetchone(),
                                       '다른 묶음에 연결된 원본입니다.')
                                self.db.claim(p, 0, manifest, connection=db)
                                db.execute("UPDATE jobs SET job=? WHERE gid=?", (existing, gid))
                            return manifest, existing, images, prior
                    self.reserve(price)
                    self.db.claim(p, price, manifest)
                try:
                    item = submit(self.hf, 'video', args, ref)
                except (RuntimeError, ValueError, OSError, LookupError, TypeError, AttributeError) as exc:
                    if not self.production:
                        raise
                    # The remote service may have billed this exact submission.
                    # Keep its reservation and claim until a human links the job.
                    self.stage(storage, '제출 확인 필요', str(exc))
                    self.held_scenes[p['scene']] = str(exc)[:2000]
                    return None
                self.db.submitted(storage, item['id'])
                self.runner.update(cost=self.spent)
                ensure(item.get('folder_id') in (None, target), '제출된 영상의 폴더가 달라 중단했습니다.')
                if self.production:
                    label_new(self.hf, self.runner.scope, manifest, item['id'])
                return manifest, item['id'], images, prior
            self.process_queue(plans, enqueue, tmp)

