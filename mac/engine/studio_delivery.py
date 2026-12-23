"""Deliver approved reference media and reviewed cuts. Persist IDs, never signed URLs."""
from contextlib import closing, contextmanager
import hashlib
from pathlib import Path
import re
import secrets
import sqlite3
import sys
import time
import unicodedata
from urllib.parse import urlsplit

import requests
from studio_media import _check_url


_CATEGORIES = {'character': '1. Characters', 'location': '2. Locations', 'prop': '3. Props',
               'voice': '4. Voice', 'etc': '5. Etc'}
_TYPES = {'video': 'video_input', 'image': 'media_input', 'audio': 'audio_input'}
_EXT = {'video': {'.mp4'}, 'image': {'.png', '.jpg', '.jpeg', '.webp'},
        'audio': {'.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'}}
_CLIP = re.compile(r'E([1-9]\d*-[1-9]\d*)_S\d{2,4}_(30|45)s_G\d{2,4}_SH\d{2,4}\.mp4', re.ASCII)
_READY = {'confirmed', 'completed', 'success', 'ok', 'ready', 'uploaded'}


def _pins(scope):
    if sys.platform == 'win32' and Path(__file__).with_name('studio_windows.py').is_file():
        from studio_windows import DELIVERY_FOLDERS, SCOPE
        if scope == SCOPE:
            return DELIVERY_FOLDERS
    return {}


def _check(ok, message):
    if not ok:
        raise ValueError(message)


def _nfc(value):
    return unicodedata.normalize('NFC', value or '')


def _key(value):
    return _nfc(value).strip().casefold()


class Delivery:
    """Only folder lookups with create=False may run before human approval."""

    def __init__(self, hf, scope, db_path):
        self.hf = hf
        self.scope = {k: scope[k] for k in ('workspace_id', 'project_id')}
        self.pins = _pins(self.scope)
        self.db_path = db_path
        self.targets = {}
        self._cast_rows = {}
        self._portraits = {}

    def _rows(self, tool, **filters):
        args = dict(self.scope, size=50, **filters)
        seen = set()
        while True:
            page = self.hf.call(tool, args.copy())
            _check(isinstance(page.get('items'), list) and not page.get('error')
                   and all(page.get(k, v) == v for k, v in self.scope.items()),
                   '힉스필드 프로젝트와 목록 응답을 확인하세요.')
            for row in page['items']:
                _check(row.get('workspace_id') == self.scope['workspace_id']
                       and ('folder_id' not in filters or row.get('folder_id') == filters['folder_id']),
                       '힉스필드 작업공간 또는 폴더가 일치하지 않습니다.')
                yield row
            if not page.get('has_more'):
                return
            cursor = page.get('cursor')
            _check(cursor and cursor not in seen, '힉스필드 목록을 끝까지 확인하지 못했습니다.')
            seen.add(cursor)
            args['cursor'] = cursor

    def _folder(self, name, parent, create, pin=None):
        filters = {'parent_folder_id': parent} if parent else {}
        matches = [f for f in self._rows('list_folders', **filters) if _key(f['name']) == _key(name)]
        _check(len(matches) <= 1, f'{name} 폴더가 중복되어 중단했습니다.')
        if not matches:
            _check(not pin, f'지정된 {name} 폴더가 없습니다. 힉스필드에서 위치를 확인하세요.')
            if not create:
                return None
            # A timed-out create must never be retried blindly.
            created = self.hf.call('create_folder', dict(project_id=self.scope['project_id'],
                                                         name=name, **filters))
            _check(created.get('folder_id'), f'{name} 폴더 생성 결과를 확인할 수 없습니다.')
            return self._folder(name, parent, False, created['folder_id'])
        row = matches[0]
        root = self.scope['project_id']
        _check(_nfc(row['name']) == name and row.get('folder_id')
               and (row.get('parent_folder_id') or root) == (parent or root)
               and (not pin or row['folder_id'] == pin), f'{name} 폴더 이름이나 위치가 바뀌었습니다.')
        return row['folder_id']

    def asset_folder(self, category, *, create=True):
        _check(category in _CATEGORIES, '에셋 분류를 확인하세요.')
        parent = self._folder('Assets', None, create, self.pins.get('Assets'))
        target = parent and self._folder(_CATEGORIES[category], parent, create)
        if target:
            self.targets[target] = ('asset', category)
        return target

    def cut_folder(self, episode, *, create=True):
        _check(re.fullmatch(r'[1-9]\d*-[1-9]\d*', episode, re.ASCII), '회차 번호를 확인하세요.')
        pin = self.pins.get(episode)
        parent = self._folder(episode + '화', None, create and not pin)
        _check(parent or not pin, '지정된 컷별영상의 상위 회차를 찾을 수 없습니다.')
        target = parent and self._folder('컷별영상', parent, create, pin)
        if target:
            self.targets[target] = ('cuts', episode)
        return target

    @contextmanager
    def _receipt(self, folder, name, sha, source_type, source_id=None):
        # Short committed writes allow the primary production ledger to keep running.
        # A lease prevents two local workers from simultaneously uploading one file.
        key = (self.scope['workspace_id'], self.scope['project_id'], folder, _key(name))
        owner = secrets.token_hex(16)
        where = ' WHERE workspace=? AND project=? AND folder=? AND name=?'
        with closing(sqlite3.connect(self.db_path, timeout=10)) as db:
            db.row_factory = sqlite3.Row
            with db:
                db.execute("""CREATE TABLE IF NOT EXISTS studio_delivery (
                    workspace TEXT, project TEXT, folder TEXT, name TEXT, sha TEXT,
                    source_type TEXT, source_id TEXT, placement_id TEXT, state TEXT,
                    owner TEXT, updated REAL, PRIMARY KEY(workspace,project,folder,name),
                    UNIQUE(workspace,project,folder,source_type,source_id))""")
                db.execute("""INSERT OR IGNORE INTO studio_delivery
                            VALUES (?,?,?,?,?,?,?,NULL,?,NULL,0)""",
                           (*key, sha, source_type, source_id, 'confirmed' if source_id else 'new'))
                claimed = db.execute('UPDATE studio_delivery SET owner=?,updated=?' + where +
                                     ' AND (owner IS NULL OR updated<?)',
                                     (owner, time.time(), *key, time.time() - 1800))
                _check(claimed.rowcount == 1, '같은 자료를 다른 작업에서 업로드하고 있습니다.')
                row = dict(db.execute('SELECT * FROM studio_delivery' + where, key).fetchone())
                _check(row['sha'] == sha and row['source_type'] == source_type,
                       f'{name} 이름으로 다른 자료를 전송한 기록이 있습니다. 중복 업로드를 중단합니다.')

            def save(state, mid, placement=None):
                with db:
                    try:
                        change = db.execute('UPDATE studio_delivery SET state=?,source_id=?,placement_id=?,'
                                            'updated=?' + where + ' AND owner=?',
                                            (state, mid, placement, time.time(), *key, owner))
                    except sqlite3.IntegrityError:
                        raise ValueError('같은 미디어 ID를 다른 파일로 등록할 수 없습니다.') from None
                    _check(change.rowcount == 1, '업로드 작업이 변경됐습니다. 진행 내역을 확인하세요.')
                row.update(state=state, source_id=mid, placement_id=placement)

            try:
                yield row, save
            finally:
                with db:
                    db.execute('UPDATE studio_delivery SET owner=NULL' + where + ' AND owner=?', (*key, owner))

    def _upload(self, name, data, kind):
        wid = self.scope['workspace_id']
        spec, = self.hf.call('media_upload', dict(workspace_id=wid, method='upload_url',
                                                  filename=name))['uploads']
        url = spec['upload_url']
        parts = urlsplit(url)
        _check(parts.scheme == 'https' and parts.hostname and parts.username is None
               and parts.port in (443, None) and spec.get('method', 'PUT').upper() == 'PUT'
               and spec.get('media_id') and spec.get('workspace_id', wid) == wid
               and spec.get('content_type', '').startswith(kind + '/'), '미디어 업로드 정보를 확인하세요.')
        # A transient gateway failure can interrupt a large cast or cut upload.
        # Reuse the same presigned PUT and bytes. Never retry a paid job or an attach.
        for attempt in range(3):
            try:
                with requests.put(url, data=data, headers={'Content-Type': spec['content_type']},
                                  timeout=(10, 180), allow_redirects=False) as response:
                    status = response.status_code
            except requests.RequestException:
                raise RuntimeError(f'{name} 업로드가 중단됐습니다. 인터넷 연결을 확인하세요.') from None
            if status == 200:
                break
            _check(status in (502, 503, 504, 520, 522, 524) and attempt < 2,
                   f'{name} 업로드 실패 (HTTP {status}). 로컬 원본은 보존됩니다.')
            time.sleep(2 ** attempt)
        return spec['media_id']

    def _resolve(self, folder, source):
        rows = list(self._rows('resolve_project_assets', folder_id=folder, sources=[source]))
        if not rows:
            return None
        _check(len(rows) == 1 and rows[0].get('item_id') == source['id']
               and rows[0].get('type') == source['type'] and rows[0].get('placement_id'),
               '요청한 파일과 힉스필드의 배치 결과가 다릅니다.')
        return rows[0]

    def _same_upload(self, remote, size, digest):
        """Another computer can use this placement only after a byte-for-byte check."""
        if (not remote.get('placement_id') or not remote.get('item_id')
                or remote.get('status', '').lower() not in _READY):
            return False
        result = self.hf.call('get_project_asset_details',
                              dict(self.scope, placement_ids=[remote['placement_id']]))
        rows = result.get('details') or []
        keys = ('placement_id', 'item_id', 'type', 'folder_id')
        if len(rows) != 1 or any(rows[0].get(k) != remote[k] for k in keys):
            return False
        file = rows[0].get('file') or {}
        url = file.get('url')
        if not url or file.get('size_bytes') not in (None, size):
            return False
        _check_url(url)
        digest_remote = hashlib.sha256()
        received = 0
        try:
            with requests.get(url, stream=True, timeout=(10, 90), allow_redirects=False) as response:
                if response.status_code != 200:
                    return False
                for chunk in response.iter_content(1024 * 1024):
                    received += len(chunk)
                    if received > size:
                        return False
                    digest_remote.update(chunk)
        except requests.RequestException:
            raise RuntimeError('힉스필드에 이미 있는 파일을 대조하지 못했습니다. 연결을 확인하세요.') from None
        return received == size and digest_remote.hexdigest() == digest

    def _cast_files(self, category):
        _check(category in ('character', 'voice'), '인물 또는 음성 분류를 확인하세요.')
        if category not in self._cast_rows:
            folder = self.asset_folder(category, create=False)
            self._cast_rows[category] = list(self._rows('list_project_assets', folder_id=folder)) if folder else []
        return self._cast_rows[category]

    def find_cast(self, category, entry):
        """Find one catalog placement in the configured project. A name alone never authorizes use."""
        rows = self._cast_files(category)
        # An existing job can have a generated download name. Avoid putting private IDs in the web app.
        matches = [r for r in rows if r.get('item_id') and
                   hashlib.sha256(r['item_id'].encode()).hexdigest() == entry.get('itemHash')]
        if not matches:
            matches = [r for r in rows if _key(entry['filename']) in {_key(r.get(k)) for k in ('name', 'file_name')}]
        if not matches:
            return None
        msg = f'{entry["filename"]} 힉스필드 원본이 중복되었거나 확인되지 않습니다.'
        _check(len(matches) == 1, msg)
        row = matches[0]
        kind = 'audio' if category == 'voice' else 'image'
        _check(row.get('type') in (_TYPES[kind], 'job') and row.get('output_kind', kind) == kind
               and row.get('placement_id') and row.get('item_id') and row.get('status') in _READY
               and row.get('project_id', self.scope['project_id']) == self.scope['project_id']
               and row.get('review_status') not in ('rejected', 'needs_review', 'in_progress'), msg)
        return {k: row[k] for k in ('placement_id', 'item_id', 'type', 'folder_id')}

    def _read_cast_file(self, remote, kind, msg):
        maximum = 64 * 1024**2
        size = None
        if remote['type'] == 'job':
            jobs = self.hf.call('jobs_wait', dict(jobs=[dict(index=0, job_id=remote['item_id'])],
                                                  timeout_seconds=0)).get('jobs') or []
            _check(len(jobs) == 1 and jobs[0].get('job_id') == remote['item_id']
                   and jobs[0].get('type', kind) == kind and jobs[0].get('status') == 'completed', msg)
            url = jobs[0].get('result_url')
        else:
            result = self.hf.call('get_project_asset_details', dict(self.scope, placement_ids=[remote['placement_id']]))
            details = result.get('details') or []
            _check(len(details) == 1 and not result.get('error')
                   and all(result.get(k, v) == v and details[0].get(k, v) == v for k, v in self.scope.items())
                   and all(details[0].get(k) == v for k, v in remote.items()), msg)
            file = details[0].get('file') or {}
            url, size = file.get('url'), file.get('size_bytes')
            _check(size is None or type(size) is int and 0 < size <= maximum, msg)
        _check(isinstance(url, str) and re.fullmatch(r'https://[a-zA-Z0-9.-]+(?::443)?/[^\s\\#]+', url), msg)
        _check_url(url)
        data = bytearray()
        try:
            with requests.get(url, stream=True, timeout=(10, 90), allow_redirects=False) as response:
                _check(response.status_code == 200, msg)
                for chunk in response.iter_content(1024 * 1024):
                    data.extend(chunk)
                    _check(len(data) <= maximum, msg)
        except requests.RequestException:
            raise RuntimeError(msg) from None
        _check(data and size in (None, len(data)), msg)
        return bytes(data), url

    def read_cast(self, remote, entry, kind):
        """Verify the actual media, including original generations. Never persist a signed URL."""
        msg = f'{entry["filename"]} 힉스필드 원본을 확인할 수 없거나 제작실 자료와 다릅니다.'
        data, url = self._read_cast_file(remote, kind, msg)
        _check(hashlib.sha256(data).hexdigest() == entry['sha256'], msg)
        return data, url

    def shared_voice(self, voice_root):
        """Reuse a previous explicit voice selection only for the same actor and recipe."""
        pattern = re.compile(re.escape(voice_root) + r'_([a-f0-9]{16})_v3\.wav')
        names = [_nfc(r.get('name') or r.get('file_name')) for r in self._cast_files('voice')]
        matches = [m for name in names if (m := pattern.fullmatch(name))]
        if not matches:
            return None
        msg = '같은 인물·목소리의 v3 음성이 중복되었거나 바뀌었습니다. 사용할 파일을 직접 첨부하세요.'
        _check(len(matches) == 1, msg)
        entry = dict(filename=matches[0][0])
        remote = self.find_cast('voice', entry)
        _check(remote and remote['type'] == 'audio_input', msg)
        data, _ = self._read_cast_file(remote, 'audio', msg)
        sha = hashlib.sha256(data).hexdigest()
        _check(sha.startswith(matches[0][1]), msg)
        entry['sha256'] = sha  # Pin the entire digest in the review ticket.
        return dict(name=entry['filename'], kind='audio', source=data, sha=sha, placement=remote, catalog=entry)

    def reuse_cast(self, folder, source):
        """Rebind a byte-verified asset after approval. Detect stale tickets and moved files."""
        remote = source['placement']
        kind = source['kind']
        msg = f'{source["name"]} 승인한 에셋의 위치 또는 내용이 바뀌었습니다. 다시 검토하세요.'
        category = 'voice' if kind == 'audio' else 'character'
        _check(self.targets.get(folder) == ('asset', category) and remote['folder_id'] == folder, msg)
        mid = remote['item_id']
        found = self._resolve(folder, dict(type=remote['type'], id=mid))
        _check(found and found.get('placement_id') == remote['placement_id'] and found.get('status') in _READY
               and found.get('review_status') not in ('rejected', 'needs_review', 'in_progress'), msg)
        self.read_cast(remote, source['catalog'], kind)
        if remote['type'] == 'job':
            name, sha = 'job:' + mid, ''
        else:
            name, sha = source['name'], source['sha']
        with self._receipt(folder, name, sha, remote['type'], mid) as (row, save):
            _check(row['source_id'] == mid, msg)
            save('attached', mid, found['placement_id'])
        return mid

    def character_job(self, folder, recipe, original):
        error = '기존 캐릭터시트의 생성 기록을 확인할 수 없습니다. 중복 생성을 중단합니다.'
        _check(self.targets.get(folder) == ('asset', 'character'), error)
        return self.image_job(folder, recipe, original)

    def image_job(self, folder, recipe, original=None, skip=(), keep=None):
        """Reuse only a completed generation with matching model, prompt, settings and source."""
        error = '기존 이미지의 생성 기록을 확인할 수 없습니다. 중복 생성을 중단합니다.'
        _check(self.targets.get(folder, (None,))[0] == 'asset', error)
        model = recipe['model']
        cache = (folder, model)
        if cache not in self._portraits:
            jobs = [r for r in self._rows('list_project_assets', folder_id=folder, source_types=['job'],
                                           output_kinds=['image'], model_ids=[model], statuses=['completed'])
                    if r.get('type') == 'job' and r.get('model_id') == model and r.get('status') == 'completed'
                    and r.get('output_kind') == 'image' and r.get('review_status') in (None, 'approved')]
            portraits = {}
            for start in range(0, len(jobs), 20):
                chunk = jobs[start:start+20]
                args = dict(self.scope, placement_ids=[job['placement_id'] for job in chunk])
                result = self.hf.call('get_project_asset_prompt', args)
                details = result.get('details') or []
                _check(not result.get('error') and len(details) == len(chunk), error)
                for row, detail in zip(chunk, details):
                    _check(detail.get('folder_id') == folder and detail.get('item_id') == row['item_id'], error)
                    prompt = detail.get('prompt')
                    if isinstance(prompt, str) and not detail.get('prompt_truncated'):
                        portraits.setdefault(prompt.strip(), []).append(row)
            self._portraits[cache] = portraits
        matches = self._portraits[cache].get(recipe['prompt'].strip(), [])
        verified = []
        for job in matches:
            if job['item_id'] in skip:
                continue
            result = self.hf.call('get_project_asset_details', dict(self.scope, placement_ids=[job['placement_id']]))
            rows = result.get('details') or []
            _check(len(rows) == 1 and not result.get('error') and
                   all(rows[0].get(k) == job[k] for k in ('placement_id', 'item_id', 'type', 'folder_id')), error)
            generation = rows[0].get('generation') or {}
            inputs, params = generation.get('inputs'), generation.get('parameters') or {}
            _check(isinstance(inputs, list) and not generation.get('inputs_truncated'), error)
            if any(params.get(k, recipe[k]) != recipe[k] for k in ('aspect_ratio', 'resolution')):
                continue
            if original:
                if len(inputs) != 1 or original not in (inputs[0].get('id'), inputs[0].get('generation_id')):
                    continue
            elif inputs:
                continue
            verified.append(job['item_id'])
        if keep in verified:
            return keep  # The picture the user went back to, not a later one with the same words.
        _check(len(verified) <= 1, '동일한 지시와 원본으로 만든 이미지가 여러 장입니다. 직접 첨부하세요.')
        return verified[0] if verified else None

    def reuse_location(self, folder, source):
        """Record an existing approved placement for recovery without attaching or uploading it again."""
        remote = source['placement']
        error = '승인한 장소 사진이 이동하거나 바뀌었습니다. 사진을 다시 확인하세요.'
        _check(self.targets.get(folder) == ('asset', 'location') and remote['folder_id'] == folder, error)
        mid = remote['item_id']
        found = self._resolve(folder, dict(type='media_input', id=mid))
        _check(found and found.get('placement_id') == remote['placement_id']
               and self._same_upload(found, len(source['source']), source['sha']), error)
        with self._receipt(folder, source['name'], source['sha'], 'media_input', mid) as (row, save):
            _check(row['source_id'] == mid, error)
            save('attached', mid, found['placement_id'])
        return mid

    def _place(self, folder, row, save, filename=None):
        source = dict(type=row['source_type'], id=row['source_id'])
        # On recovery, first check whether a timed-out attach actually succeeded.
        found = self._resolve(folder, source)
        if not found:
            reply = self.hf.call('attach_project_assets', dict(self.scope, folder_id=folder,
                                                               sources=[source]))
            results = reply.get('results') or []
            _check(reply.get('all_succeeded') is True and len(results) == 1
                   and not results[0].get('error') and results[0].get('index', 0) == 0
                   and results[0].get('success', True) is True,
                   '폴더에 자료를 연결하지 못했습니다. 해당 작업을 이어받으세요.')
            found = self._resolve(folder, source)
        _check(found and (found.get('status') or '').lower() in _READY,
               '폴더에서 전송한 자료를 확인할 수 없습니다. 진행 내역에서 이어받으세요.')
        if filename:
            download = _nfc(found.get('file_name') or found.get('name'))
            if (row['source_type'] == 'audio_input' and filename.lower().endswith('.wav')
                    and _nfc(found.get('name')) == filename and download == filename[:-4] + '.mp3'):
                # Some placements label the download as MP3 even when the original remains a WAV.
                # Accept that display alias only after comparing the actual stored bytes.
                self.read_cast({k: found[k] for k in ('placement_id','item_id','type','folder_id')},
                               dict(filename=filename, sha256=row['sha']), 'audio')
            elif (row['source_type'] == 'media_input' and download != filename
                  and found.get('folder_id') == folder and _nfc(found.get('name')) == filename
                  and Path(download).stem == Path(filename).stem
                  and {Path(filename).suffix.lower(), Path(download).suffix.lower()} == {'.jpg', '.jpeg'}):
                # The service canonicalizes a JPEG extension on download. Accept
                # only this alias for the same placement and original file bytes.
                self.read_cast({k: found[k] for k in ('placement_id','item_id','type','folder_id')},
                               dict(filename=filename, sha256=row['sha']), 'image')
            else:
                _check(download == filename, f'힉스필드 다운로드 파일명이 {filename}과 다릅니다. 확인이 필요합니다.')
        save('attached', source['id'], found['placement_id'])
        return dict(source, placement_id=found['placement_id'], folder_id=folder)

    def attach_job(self, folder_id, job_id):
        """Ensure a generated asset is available at the intended project placement."""
        _check(self.targets.get(folder_id, (None,))[0] == 'asset' and job_id,
               '생성 자료는 확인한 에셋 폴더에만 연결할 수 있습니다.')
        with self._receipt(folder_id, 'job:' + job_id, '', 'job', job_id) as (row, save):
            return self._place(folder_id, row, save)

    def publish(self, folder_id, path, kind, *, expected_sha=None):
        """Call only for approved assets or final shots from a passed quality check."""
        path = Path(path)
        name = _nfc(path.name)
        _check(kind in _TYPES and path.suffix.lower() in _EXT[kind]
               and path.is_file() and not path.is_symlink() and not name.startswith('.'),
               '전송할 미디어 파일 또는 형식을 확인하세요.')
        target = self.targets.get(folder_id)
        if kind == 'video':
            clip = _CLIP.fullmatch(name)
            _check(clip and target == ('cuts', clip[1])
                   and not any(part.startswith('.studio-') for part in path.parts),
                   '해당 회차의 검수 완료 컷 파일만 컷별영상에 올릴 수 있습니다.')
        else:
            _check(target and target[0] == 'asset'
                   and (target[1] == 'etc' or (target[1] == 'voice') == (kind == 'audio')),
                   '미디어 종류에 맞는 에셋 폴더를 확인하세요.')
        data = path.read_bytes()
        _check(data, '빈 파일은 전송하지 않습니다.')
        digest = hashlib.sha256(data).hexdigest()
        _check(expected_sha is None or expected_sha == digest, f'{name} 검수본과 전송 파일이 다릅니다.')
        with self._receipt(folder_id, name, digest, _TYPES[kind]) as (row, save):
            matches = [r for r in self._rows('list_project_assets', folder_id=folder_id)
                       if _key(name) in {_key(r.get(k)) for k in ('file_name', 'name')}]
            conflict = f'힉스필드에 {name}과 같은 이름의 다른 자료가 있습니다. 중복 전송을 중단합니다.'
            _check(len(matches) <= 1, conflict)
            if matches:
                remote = matches[0]
                _check(remote.get('type') == row['source_type'], conflict)
                if not row['source_id']:
                    _check(self._same_upload(remote, len(data), digest), conflict)
                    save('confirmed', remote['item_id'])
                _check(remote.get('item_id') == row['source_id'], conflict)
            if row['state'] == 'new':
                save('uploaded', self._upload(name, data, kind))
            if row['state'] == 'uploaded':
                mid = row['source_id']
                result, = self.hf.call('media_confirm', dict(workspace_id=self.scope['workspace_id'],
                                                             media_id=mid, type=kind))['results']
                _check(result.get('media_id') == mid and result.get('status', '').lower() in _READY,
                       f'{name} 업로드가 아직 확정되지 않았습니다.')
                save('confirmed', mid)
            return self._place(folder_id, row, save, name)
