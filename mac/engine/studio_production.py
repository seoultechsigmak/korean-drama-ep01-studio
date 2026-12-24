"""Single-click episode production, with separate support for older review tickets."""
from collections import Counter
from contextlib import closing, contextmanager, ExitStack
from copy import deepcopy
import hashlib
import json
import math
from pathlib import Path
import re
import secrets
import shutil
import sqlite3
import sys
import os
import subprocess
import threading
import time
import unicodedata
from urllib.parse import unquote, urlsplit

import requests

from studio_mcp import Higgsfield
from studio_delivery import Delivery
from studio_individual import MOTION_POLICY, summary as individual_summary
from studio_pipeline import Pipeline, estimate, register, video_settings, voice_options
from studio_recovery import ApprovedRun, PendingTransfer
import studio_references as reference_stage
import studio_refs
import studio_episode_run as episode_run
import tempfile
from studio_media import _check_url, output_paths, process_video

if sys.platform == 'win32' and Path(__file__).with_name('studio_windows.py').is_file():
    from studio_windows import ROOT, WEB, OUTPUT, DB, SCOPE, CAST_IMAGES
else:
    ROOT = Path(__file__).resolve().parents[1]
    WEB = ROOT / 'web'
    OUTPUT = None
    CAST_IMAGES = None
    DB = None
    SCOPE = {}

EXT = {'image': {'.png', '.jpg', '.jpeg', '.webp'}, 'audio': {'.mp3', '.wav', '.m4a'},
       'video': {'.mp4', '.mov', '.webm'}}
SETTINGS = dict(resolution='720p', aspect_ratio='16:9')
STAGING = 'previs-v1'
PREFLIGHT = 'preflight-v1'
DIRECTION_POLICY = 'direction-v2'
REFERENCE_POLICY = dict(version=2,workflow='delivery-2',staging=STAGING,voice='episode-v1',
                        cast='cast-v1',prop='single-nb3-v1',video=MOTION_POLICY,preflight=PREFLIGHT)
MAX_LOCATION_BYTES = 64 * 1024**2
MAIN_VOICES = frozenset({'김 선생님', '나디아', '루카스', '미오', '시우', '아델', '장홍', '정 선생님',
                         '준영', '트랑 엄마', '엄마', '트랑', '김선생님', '정선생님', '김시우', '이준영', '트랑엄마'})
MAIN_ACTORS = frozenset(name.replace(' ', '') for name in MAIN_VOICES)
CAST_ALIASES = {'엄마':'트랑엄마', '김시우':'시우', '이준영':'준영', '배달원':'배달직원',
                '카페점원':'카페직원', '올리브영점원':'올리브영직원'}
# Only public scene labels come from the browser. The file names stay in the local launcher.
LOCATION_FILES = {
    '중앙도서관 정문': '중앙도서관 정문.png', '학교 앞 거리': '학교 앞 거리.png',
    '붕어방 잔디': '붕어방 잔디.png', '올리브영': '올리브영.png', '국제관': '국제관.jpg',
    '운동장벤치': '운동장벤치.png', '향학로': '학교 거리(향학로).png', '기숙사 로비': '기숙사 로비.png',
    '카페 공연': 'ChatGPT 이미지 2026년 11월 25일 오후 04_58_38.png',
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def batch_limit(plans):
    require(isinstance(plans, list) and 1 <= len(plans) <= 100, '생성할 묶음을 선택하세요.')
    require(all(isinstance(p, dict) and type(p.get('limit')) is int and p['limit'] in (30, 45)
                for p in plans), '30초 또는 45초 버전을 선택하세요. 이전 제작실은 새로고침하세요.')
    limit = plans[0]['limit']
    require(all(p['limit'] == limit for p in plans), '30초와 45초 버전은 각각 따로 승인하세요.')
    return limit


def validate_staging(request):
    """Only the current group's sheets direct framing."""
    require(request.get('staging') == STAGING, '제작실을 새로고침하고 실제 장소와 프리비즈 구도표를 확인하세요.')
    for p in request['plans']:
        gid = p.get('id', '')
        tags = p.get('stageTags')
        refs = p.get('refs')
        require(p.get('stageVersion') == STAGING and isinstance(p.get('prompt'), str)
                and 'PREVIS / ' in p['prompt'] and isinstance(refs, list) and all(isinstance(r, dict) for r in refs)
                and isinstance(tags, list) and tags and all(isinstance(t, str) and re.fullmatch(r'@IMAGE[1-9]\d*', t)
                                                         for t in tags) and len(tags) == len(set(tags)),
                f'{gid} 현재 묶음의 프리비즈 구도표와 PREVIS / 지시문을 확인하세요.')
        sheets, places = set(), set()
        for r in refs:
            sheet, place = r.get('previsSheet') is True, r.get('realLocation') is True
            if not (sheet or place):
                require(r.get('category') != 'location', f'{gid} 실제 장소 사진을 직접 첨부하세요.')
                continue
            tag = r.get('tag')
            require(sheet != place and r.get('role') == 'image' and not r.get('previous')
                    and isinstance(tag, str) and re.fullmatch(r'@IMAGE[1-9]\d*', tag),
                    f'{gid} 구도표와 실제 장소는 각각 별도의 이미지로 첨부하세요.')
            if sheet:
                require(r.get('category') == 'etc' and r.get('attachment') and not r.get('url'),
                        f'{gid} 구도표를 PNG 또는 JPEG로 다시 첨부하세요.')
                require(('boardId' not in r or (r['boardId'] == gid) == (tag in tags))
                        and ('inherited' not in r or r['inherited'] is (tag not in tags)),
                        f'{gid} 현재 구도표와 이전 묶음의 구도표를 구분해 주세요.')
                sheets.add(tag)
            else:
                require(r.get('category') == 'location' and any(r.get(k) for k in
                        ('attachment', 'url', 'locationPhoto', 'lookupTitle')), f'{gid} 실제 장소 사진을 직접 첨부하세요.')
                places.add(tag)
        require(places and set(tags) <= sheets and not sheets.intersection(places),
                f'{gid} 실제 장소 사진과 현재 묶음의 구도표가 모두 필요합니다.')


def direction_rows(plan, text, count):
    """Pre-version recovery records are V1. New requests identify the version explicitly."""
    version = plan.get('promptVersion', 1)
    issue = f"{plan['id']} 프롬프트 버전과 컷별 연출 지시를 확인하세요."
    markers = re.findall(r'^(?:END )?DIRECTION V2\b', text, re.M)
    require(type(version) is int and version in (1, 2), issue)
    if version == 1:
        require(not markers, issue)
        return None
    block = re.search(r'^DIRECTION V2\n(.*?)^END DIRECTION V2[ \t]*$', text, re.M | re.S)
    require(block and markers == ['DIRECTION V2', 'END DIRECTION V2'], issue)
    rows = [line for line in block[1].splitlines() if re.match(r'^P\d+\b', line)]
    require(len(rows) == count, issue)
    return rows


def validate_motion(request):
    """Require the intervals in every approved panel, even for a held camera."""
    require(request.get('motionPolicy') == MOTION_POLICY, '제작실을 새로고침하고 동작별 생성 구간을 확인하세요.')
    require(request.get('preflightPolicy') == PREFLIGHT, '최신 제작실에서 프리비즈 자체 검수를 진행하세요.')
    layout = request.get('layout', 'adaptive')
    require(layout in ('adaptive', 'front', 'previous'), '묶음 분할 기준을 확인하세요.')
    targets = dict(reaction=45, dialogue=45, movement=30, handoff=20, complex=15)
    # Both web builds send physical-action-v1. Require a single consistent
    # strategy per request. Old signed plans still use the per-level caps.
    compatible = {'difficulty', 'fill'}
    for p in request['plans']:
        m = p.get('motion')
        gid = p['id']
        issue = f'{gid} 동작 난이도와 권장 길이를 확인하세요.'
        require(isinstance(m, dict) and isinstance(m.get('level'), str) and m['level'] in targets
                and p.get('limit') in (30, 45) and type(m.get('target')) is int
                and type(p.get('duration')) in (int, float) and 0 < p['duration'] <= p['limit'], issue)
        cap = min(p['limit'], targets[m['level']])
        if m['target'] != cap or m.get('exception') is not (layout == 'adaptive' and p['duration'] > cap):
            compatible.discard('difficulty')
        if m['target'] != p['limit'] or m.get('exception') is not False:
            compatible.discard('fill')
        require(compatible, issue)
        text = p['prompt'].replace('\r\n','\n')
        message = f'{gid} 프리비즈의 샷별 동작과 검수 구간이 일치하지 않습니다.'
        before, header, body = text.partition('\nMOTION CHECKS v1\n')
        rows, end, _ = body.partition('\nEND MOTION CHECKS')
        require(header and end and text.count('MOTION CHECKS') == 2 and
                before.count('END PREVIS') == 1 and len(rows.splitlines()) == len(p['shots']), message)
        marks = re.findall(r'^#(\d+) ([\d.]+)–([\d.]+)s ', before.rsplit('PREVIS / ',1)[-1], re.M)
        directions = direction_rows(p, text, len(marks))
        cursor = 0
        audit = p.get('previsAudit')
        require(isinstance(audit, dict) and audit.get('version') == PREFLIGHT and audit.get('passed') is True
                and audit.get('errors') == [] and type(audit.get('checked')) is int and audit['checked'] == len(marks)
                and type(audit.get('samples')) is int and audit['samples'] >= 3 * len(marks)
                and type(audit.get('checkpoints')) is int and audit['checkpoints'] == rows.count('[Beat '),
                f'{gid} 프리비즈 자체 검수 누락 또는 보류입니다. 구도를 다시 확인하세요.')
        for shot,line in zip(p['shots'],rows.splitlines()):
            match = re.fullmatch(r'SH(\d+) \| panels (\d+(?:,\d+)*) \| (.+)', line)
            require(match and match[1] == f"{shot['num']:02d}", message)
            indexes = match[2].split(',')
            require(indexes == re.findall(r'(?:^| / )#(\d+) (?=\S)', match[3]), message)
            start = shot['start']
            details = re.split(r' / (?=#\d+ )', match[3])
            require(len(details) == len(indexes), message)
            for i,detail in zip(indexes, details):
                require(cursor < len(marks) and i == marks[cursor][0] == str(cursor+1), message)
                if directions is not None:
                    prefix = f'P{cursor+1:02d} · SH{match[1]} · '
                    require(directions[cursor].startswith(prefix) and directions[cursor][len(prefix):].strip(),
                            f'{gid} 프리비즈 {i}번의 연출 지시가 샷과 다릅니다.')
                _, a, b = marks[cursor]
                require(abs(float(a)-start)<.001 and float(b)>start, message)
                beats = re.findall(r'\[Beat (\d+(?:\.\d+)?)s ([A-Za-z_-]+)\] (?=\S)', detail)
                times = [float(t) for t, _ in beats]
                require(len(times) == detail.count('[Beat ') and times == sorted(times)
                        and all(float(a) <= t <= float(b) for t in times), message)
                start = float(b)
                cursor += 1
            require(abs(start-shot['end'])<.001, message)
        require(cursor == len(marks), message)


def validate_speakers(p):
    """Every speaker must have exactly one source, including off-screen dialogue."""
    gid = p['id']
    speakers = p.get('speakers', [])
    attached = [r.get('character') for r in p['refs'] if r['role'] == 'audio']
    # Legacy internal plans have no episode counts and must reference every speaker.
    episode_policy = 'nativeSpeakers' in p or 'speakerGroups' in p
    native = p.get('nativeSpeakers') if episode_policy else []
    require(isinstance(speakers, list) and isinstance(native, list)
            and all(isinstance(x, str) and x and x == x.strip() for x in speakers + attached + native)
            and len(set(speakers)) == len(speakers) and sorted(speakers) == sorted(attached + native),
            f'{gid} 실제 대사 화자와 음성 참조 또는 영상 내 발화 목록이 다릅니다.')
    if episode_policy:
        groups = p.get('speakerGroups')
        require('speakers' in p and isinstance(groups, dict) and set(groups) == set(speakers)
                and all(type(n) is int and n > 0 for n in groups.values()),
                f'{gid} 회차 전체의 화자별 발화 묶음 수를 확인하세요.')
        singletons = {name for name, n in groups.items() if n == 1 and name not in MAIN_VOICES}
        require(set(native) == singletons, f'{gid} 한 묶음에서만 말하는 단역만 별도 음성 참조를 생략하세요.')


def validate_speaker_counts(plans):
    # A partial approval may omit groups, but never more than the declared total.
    selected = Counter(name for p in plans for name in p.get('speakers', []))
    declared = {}
    for p in plans:
        for name, count in p.get('speakerGroups', {}).items():
            require(count >= selected[name] and declared.setdefault(name, count) == count,
                    f'{p["id"]} {name}의 회차 전체 발화 묶음 수가 승인 목록과 맞지 않습니다.')


def group_id(p, sequence, *, production=False):
    # Browser prompts keep their public IDs. New Wan jobs have a separate
    # namespace from the original 45s cut layout, including during recovery.
    version = 'V2-' if production and p['limit'] == 45 else ''
    return f"E{p['episode']}-S{p['scene']:02d}-{version}{p['limit']}s-G{sequence:02d}"


def legacy_id(gid):
    """Only old 45s jobs can refer back to the original unversioned ledger."""
    return gid if '-V2-45s-' in gid else gid.replace('-45s-G', '-G')


def available_output(output, p):
    gid, shots = p['id'], p['shots']
    if p.get('attemptId'):
        # A later version is stored under its own job ID and never touches earlier exports.
        return output_paths(output, gid, shots)[0].name
    result = None
    for candidate in dict.fromkeys((gid, legacy_id(gid))):
        original, clips = output_paths(output, candidate, shots)
        if candidate == gid:
            result = original.name
        # A previous export can have more shots than this revision.
        prefix = original.name.removesuffix('_원본.mp4')
        require(not any(path.exists() or path.is_symlink() for path in [original, *clips])
                and not any(output.glob(prefix + '_SH*.mp4')),
                f'{candidate} 대상 파일이 이미 있습니다. 중복 생성을 중단합니다.')
    return result


def check_disk(output):
    if sys.platform == 'win32':
        require(output and output.is_dir() and output.resolve().drive.upper() == 'E:',
                '외장 E 드라이브의 06_비디오 폴더를 연결해 주세요.')
    else:
        require(output and output.is_dir(), '선택한 영상 폴더가 없습니다. 저장 장치를 연결하거나 폴더를 다시 선택하세요.')
    require(os.access(output, os.W_OK), '영상 폴더에 쓸 수 없습니다. 접근 권한을 확인하세요.')
    require(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'FFmpeg와 ffprobe가 필요합니다.')
    from studio_media import check_ffmpeg
    check_ffmpeg()
    require(shutil.disk_usage(output).free >= 512 * 1024**2, '영상 폴더의 여유 공간이 부족합니다.')


def billing_workspace(hf):
    available = [w for w in hf.call('list_workspaces', {})['workspaces'] if w.get('is_billing_eligible', True)]
    selected = [w for w in available if w.get('is_selected')]
    if not selected and len(available) == 1:
        selected = available
    require(len(selected) == 1, '힉스필드에서 크레딧을 사용할 작업공간을 먼저 선택한 뒤 다시 연결하세요.')
    return selected[0]


def project(hf, scope):
    require(billing_workspace(hf)['id'] == scope['workspace_id'],
            '연결 계정 또는 결제 작업공간이 변경됐습니다. 기존 작업공간으로 돌아가거나 생성 설정을 다시 선택하세요.')
    p = hf.call('get_project', scope.copy())['project']
    require(p['id'] == scope['project_id'] and p['workspace_id'] == scope['workspace_id']
            and p['surface'] == 'cinematic_studio' and not p.get('archived_at'),
            '연결된 시네마 스튜디오 프로젝트를 확인하세요.')
    return p['name']


def location_rows(hf, scope, *, missing_ok=False):
    reader = Delivery(hf, scope, db_path=None)
    target = reader.asset_folder('location', create=False)
    if missing_ok and not target:
        return []
    require(target, '힉스필드 Assets의 2. Locations를 확인하세요.')
    rows = reader._rows('list_project_assets', folder_id=target, source_types=['media_input'], output_kinds=['image'])
    return [(unicodedata.normalize('NFC', row.get('file_name') or row.get('name') or ''), row) for row in rows]


def location_details(hf, scope, rows, query, *, by_stem=False):
    error = '등록한 장소 사진이 없거나 중복됩니다. 실제 장소 사진을 직접 첨부하세요.'
    matches = [(name, r) for name, r in rows if Path(name).suffix.lower() in EXT['image']
               and Path(name).name == name and (Path(name).stem if by_stem else name) == query]
    require(len(matches) == 1, error)
    filename, row = matches[0]
    require(row.get('type') == 'media_input' and row.get('output_kind') == 'image'
            and row.get('status') == 'uploaded' and row.get('placement_id') and row.get('item_id')
            and row.get('project_id', scope['project_id']) == scope['project_id'], error)
    response = hf.call('get_project_asset_details', dict(scope, placement_ids=[row['placement_id']]))
    details = response.get('details') or []
    require(not response.get('error') and len(details) == 1
            and all(response.get(k, v) == v and details[0].get(k, v) == v for k, v in scope.items())
            and all(details[0].get(k) == row[k] for k in ('placement_id', 'item_id', 'folder_id', 'type')), error)
    file = details[0].get('file') or {}
    url = file.get('url')
    require(unicodedata.normalize('NFC', file.get('name') or filename) == filename
            and isinstance(url, str)
            and re.fullmatch(r'https://[a-zA-Z0-9.-]+(?::443)?/[^\s\\#]+', url), error)
    _check_url(url)
    return filename, {k:row[k] for k in ('placement_id','item_id','folder_id')}, url, file.get('size_bytes')


def location_url(hf, scope, filename):
    """Read one existing location upload. Do not create folders, cache URLs or download files."""
    project(hf, scope)
    return location_details(hf, scope, location_rows(hf, scope), filename)[2]


def location_source(hf, scope, assets, ref, *, missing_ok=False):
    """Keep only original bytes and verified placement identity in the approval ticket."""
    by_stem = not ref.get('locationPhoto')
    title = ref.get('lookupTitle') if by_stem else ref['locationPhoto']
    message = '장소 사진을 찾거나 확인할 수 없습니다. 실제 장소 사진을 직접 첨부하세요.'
    require(isinstance(title, str) and title.strip(), message)
    title = unicodedata.normalize('NFC', title)
    query = title if by_stem else LOCATION_FILES.get(title)
    if missing_ok and not query:
        query, by_stem = title, True
    require(query, message)
    key = ('location', by_stem, query)
    if key not in assets:
        try:
            if ('locations',) not in assets:
                assets[('locations',)] = location_rows(hf, scope, missing_ok=missing_ok)
            if missing_ok and not any((Path(n).stem if by_stem else n)==query for n,_ in assets[('locations',)]):
                return None
            name, placement, url, size = location_details(hf, scope, assets[('locations',)], query, by_stem=by_stem)
            with requests.get(url, stream=True, timeout=(10, 45), allow_redirects=False) as response:
                require(response.status_code == 200, message)
                data = bytearray()
                for chunk in response.iter_content(1024 * 1024):
                    data.extend(chunk)
                    require(len(data) <= MAX_LOCATION_BYTES, message)
            require(data and (size is None or len(data) == size), message)
            assets[key] = dict(name=name, source=bytes(data), kind='image', sha=hashlib.sha256(data).hexdigest(),
                               placement=placement, length=0)
        except Exception:
            # A download exception may embed a signed URL. Never forward it to a log or the browser.
            raise ValueError(message) from None
    return assets[key]


def verify_reference(source, sheet):
    """Use the local decoder before quoting, without writing or transcoding the reference."""
    error = '프리비즈 구도표 또는 실제 장소 사진을 읽을 수 없습니다. 이미지 파일을 다시 첨부하세요.'
    ext = Path(source['name']).suffix.lower()
    require(ext in ({'.png', '.jpg', '.jpeg'} if sheet else EXT['image']), error)
    if source.get('verifiedImage'):
        return
    data = payload(source)
    require(0 < len(data) <= MAX_LOCATION_BYTES, error)
    codec = {'.png':'png', '.jpg':'mjpeg', '.jpeg':'mjpeg', '.webp':'webp'}[ext]
    try:
        result = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-protocol_whitelist', 'pipe',
                                 '-f', 'image2pipe', '-c:v', codec, '-max_pixels', '64000000', '-i', 'pipe:0',
                                 '-frames:v', '1', '-f', 'null', '-'], input=data, capture_output=True, timeout=15,
                                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except (OSError, subprocess.SubprocessError):
        raise ValueError(error) from None
    require(result.returncode == 0, error)
    source['verifiedImage'] = True


def folder(hf, scope, name, parent=None, *, create=False):
    args = {'project_id': scope['project_id']}
    if parent:
        args['parent_folder_id'] = parent
    paging = dict(args, workspace_id=scope['workspace_id'], size=50)
    matches, seen = [], set()
    while True:
        page = hf.call('list_folders', paging.copy())
        require(isinstance(page, dict) and not page.get('error') and isinstance(page.get('items'), list)
                and isinstance(page.get('has_more'), bool)
                and all(page.get(k, v) == v for k, v in scope.items())
                and all(isinstance(r, dict) and r.get('folder_id') and isinstance(r.get('name'), str)
                        for r in page['items']), '폴더 목록이 불완전해 새 폴더를 만들지 않았습니다.')
        for row in page['items']:
            if row['name'].strip().casefold() == name.casefold():
                require(row['name'] == name and row['workspace_id'] == scope['workspace_id']
                        and (row.get('parent_folder_id') or scope['project_id']) == (parent or scope['project_id']),
                        f'{name}과 비슷한 폴더가 있어 위치 확인이 필요합니다.')
                matches.append(row['folder_id'])
        if not page.get('has_more'):
            break
        cursor = page.get('cursor')
        require(cursor and cursor not in seen, '폴더 목록을 끝까지 확인하지 못했습니다.')
        seen.add(cursor)
        paging['cursor'] = cursor
    require(len(matches) <= 1, f'{name} 폴더가 중복되어 중단했습니다.')
    if matches:
        return matches[0]
    if create:
        row = hf.call('create_folder', dict(args, name=name))
        require(row.get('folder_id') and row.get('name', name) == name
                and row.get('project_id', scope['project_id']) == scope['project_id']
                and (row.get('parent_folder_id') or scope['project_id']) == (parent or scope['project_id']),
                '새 폴더 위치를 확인하지 못했습니다.')
        return row['folder_id']


def local_asset(url):
    raw = unquote(url)
    require(raw.startswith('media/') and ':' not in raw and '\\' not in raw, '제작실 자료 경로를 확인하세요.')
    path = (WEB / raw).resolve()
    require(path.is_relative_to((WEB / 'media').resolve()) and path.is_file(), '제작실 자료를 찾을 수 없습니다.')
    return path


def cast_entry(assets, ref, kind):
    """Read data only. The browser cannot select an arbitrary filename, remote ID or URL."""
    if ('catalog',) not in assets:
        try:
            text = (WEB / 'studio-cast-catalog.js').read_text(encoding='utf-8-sig')
            match = re.fullmatch(r'\s*globalThis\.StudioCastCatalog\s*=\s*(\{.*\})\s*;?\s*', text, re.S)
            catalog = json.loads(match[1]) if match else {}
            require(catalog.get('version') == 1, '카탈로그 버전')
        except (OSError, ValueError):
            raise ValueError('제작실 캐릭터·음성 목록을 갱신하고 다시 열어 주세요.') from None
        assets[('catalog',)] = catalog
    catalog = assets[('catalog',)]
    error = '캐릭터시트와 v3 음성 목록이 다릅니다. 제작실을 새로고침하고 다시 검토하세요.'
    key = ref.get('castKey')
    require(isinstance(key, str) and kind in ('image', 'audio'), error)
    entry = catalog['voices' if kind == 'audio' else 'characters'].get(key)
    require(isinstance(entry, dict) and isinstance(entry.get('sha256'), str)
            and re.fullmatch(r'[0-9a-f]{64}', entry['sha256']) and entry['sha256'] == ref.get('castSha256')
            and (not entry.get('itemHash') or re.fullmatch(r'[0-9a-f]{64}', entry['itemHash'])), error)
    name = entry.get('filename')
    require(isinstance(name, str) and Path(name).name == name and not name.startswith('.')
            and not re.search(r'[\\/:\x00-\x1f]', name) and Path(name).suffix.lower() in EXT[kind]
            and (kind != 'audio' or name.lower().endswith('_v3.wav')), error)
    return entry


def cast_identity(ref, plan):
    who = ''.join(unicodedata.normalize('NFC', str(ref.get('character') or '')).split())
    actor = CAST_ALIASES.get(who, who)
    if actor in ('직원', '점원'):
        title = ''.join(unicodedata.normalize('NFC', str(plan.get('sceneTitle') or '')).split())
        if '올리브영' in title:
            actor = '올리브영직원'
        elif '카페' in title or '커피숍' in title:
            actor = '카페직원'
    return actor


def cast_source(assets, ref, kind, plan, connect, scope):
    """Check each shared file once per review, including references inherited by later groups."""
    entry = cast_entry(assets, ref, kind)
    name = ref['castKey']
    category = 'voice' if kind == 'audio' else 'character'
    actor = cast_identity(ref, plan)
    require(ref.get('category') == category and (actor == name.replace(' ', '')
            or (actor == '트랑' and name == '트랑(츄리닝)' and kind == 'image'))
            and (not ref.get('url') or unquote(ref['url']) == unquote(entry.get('url') or '')),
            f'{name} 인물과 선택한 참조가 다릅니다. 최신 제작실을 다시 열어 주세요.')
    key = ('cast', kind, name)
    if kind == 'image' and ref.get('regenerate') is True:
        require(str(ref.get('brief') or '').strip(), f'{name} 의상 변경을 선택했다면 변경 내용을 입력하세요.')
    if key not in assets:
        src = local_asset(entry['url']) if entry.get('url') else None
        # These pictures stay out of public Pages and the downloadable Mac ZIP.
        # Only the owner's project may use a verified local copy in its image folder.
        if not src and kind == 'image' and CAST_IMAGES and scope == SCOPE:
            copy = CAST_IMAGES / entry['filename']
            if copy.is_file() and not copy.is_symlink() and copy.resolve().parent == CAST_IMAGES.resolve():
                src = copy
        if src:
            require(hashlib.sha256(src.read_bytes()).hexdigest() == entry['sha256'],
                    f'{name} 제작실 파일이 공용 원본과 다릅니다. 최신 자료를 확인하세요.')
        if ('cast_reader',) not in assets:
            assets[('cast_reader',)] = Delivery(connect(), scope, db_path=None)
        reader = assets[('cast_reader',)]
        remote = reader.find_cast(category, entry)
        if remote:
            data, _ = reader.read_cast(remote, entry, kind)
            if not src:
                src = data
        require(src, f'{name} 공용 원본이 없습니다. 힉스필드 Assets를 확인하거나 직접 첨부하세요.')
        source = dict(name=entry['filename'], source=src, kind=kind, sha=entry['sha256'], catalog=entry,
                      placement=remote, length=duration(src, 'audio') if kind == 'audio' else 0)
        if kind == 'image':
            verify_reference(source, False)
        assets[key] = source
    return assets[key]


def duration(data, role):
    # Uploaded audio/video containers often need to seek past the last packet.
    if not isinstance(data, Path):
        with tempfile.TemporaryDirectory(prefix='studio-duration-') as folder:
            source = Path(folder) / 'input.bin'
            source.write_bytes(data)
            return duration(source, role)
    args = ['ffprobe','-v','error','-protocol_whitelist','file',
            '-format_whitelist','wav,mp3,aac,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,flac',
            '-show_entries','format=duration:stream=codec_type,duration','-of','json',str(data)]
    result = subprocess.run(args, capture_output=True, timeout=30,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    require(result.returncode == 0, '첨부 파일의 길이를 읽을 수 없습니다.')
    meta = json.loads(result.stdout)
    stream = next((s for s in meta.get('streams', []) if s.get('codec_type') == role), {})
    length = float(meta.get('format', {}).get('duration') or stream.get('duration') or 0)
    require(stream and (2 if role == 'audio' else 0.01) <= length <= 45,
            '음성은 2~45초, 참조 영상은 총 45초 이하여야 합니다.')
    return length


def payload(asset):
    source = asset['source']
    data = source.read_bytes() if isinstance(source, Path) else source
    require(hashlib.sha256(data).hexdigest() == asset['sha'], '검토한 자료가 바뀌었습니다. 다시 확인하세요.')
    return data


def upload(hf, scope, asset):
    data = payload(asset)
    workspace = dict(workspace_id=scope['workspace_id'])
    spec = hf.call('media_upload', dict(workspace, method='upload_url', filename=asset['name']))['uploads'][0]
    url = spec['upload_url']
    require(urlsplit(url).scheme == 'https' and spec.get('method', 'PUT').upper() == 'PUT',
            '자료 업로드 주소를 확인하지 못했습니다.')
    try:
        with requests.put(url, data=data, headers={'Content-Type': spec['content_type']},
                          timeout=(10, 180), allow_redirects=False) as response:
            require(response.status_code == 200, '참조 자료 업로드 오류')
    except requests.RequestException:
        raise RuntimeError('자료 전송에 실패했습니다. 인터넷 연결을 확인하세요.') from None
    media_id = spec['media_id']
    row = hf.call('media_confirm', dict(workspace, media_id=media_id, type=asset['kind']))['results'][0]
    require(row['media_id'] == media_id and row['status'].lower() in ('confirmed', 'completed', 'success', 'ok', 'ready', 'uploaded'),
            '힉스필드에서 업로드 완료를 확인하지 못했습니다.')
    return media_id


class Rejected(ValueError):
    """Higgsfield itself confirmed that this job will never produce a video."""


def wait_result(hf, job_id, report):
    deadline = time.monotonic() + 3 * 3600
    while time.monotonic() < deadline:
        r = hf.call('jobs_wait', {'jobs': [{'index': 0, 'job_id': job_id}], 'timeout_seconds': 15})
        # An incomplete lookup is a recoverable scene error, never a rejection.
        rows = r.get('jobs') if isinstance(r, dict) else None
        require(isinstance(rows, list) and len(rows) == 1 and isinstance(rows[0], dict)
                and not r.get('error'), '영상 조회 응답을 확인할 수 없습니다. 같은 작업 번호로 다시 가져오세요.')
        job = rows[0]
        require(job.get('job_id') == job_id, '작업 번호 불일치')
        require(isinstance(job.get('status'), str) and job['status'].strip(), '영상 상태를 확인할 수 없습니다.')
        status = job['status']
        if status == 'completed':
            require(isinstance(job.get('result_url'), str) and job['result_url'].strip(),
                    '완료된 영상의 주소를 확인할 수 없습니다. 같은 작업 번호로 다시 가져오세요.')
            return job['result_url']
        if status in ('failed', 'canceled', 'nsfw', 'ip_detected'):
            raise Rejected(f'생성 상태 {status} · 힉스필드에서 확인하세요. 자동 재생성하지 않습니다.')
        require(not r.get('all_terminal') and not r.get('aborted')
                and status not in ('failed', 'canceled', 'nsfw', 'ip_detected')
                and (status != 'lookup_failed' or job.get('retryable')),
                f'생성 상태 {status} · 힉스필드에서 확인하세요. 자동 재생성하지 않습니다.')
        report('힉스필드 생성 대기 · ' + status)
        time.sleep(max(2, min(30, r.get('poll_after_seconds') or 3)))
    raise RuntimeError('대기 시간이 지났습니다. 진행 내역에서 같은 작업을 이어받으세요.')


class Ledger:
    """Commit a durable unique claim before sending any paid request."""
    def __init__(self, path):
        self.path = path

    @contextmanager
    def connect(self):
        with closing(sqlite3.connect(self.path, timeout=10)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("""CREATE TABLE IF NOT EXISTS jobs (
                gid TEXT PRIMARY KEY, fingerprint TEXT, shots TEXT, price REAL,
                job TEXT, result TEXT, updated INTEGER)""")
            # Keep the original seven-column jobs table usable for old downloads.
            db.execute("""CREATE TABLE IF NOT EXISTS job_refs (
                gid TEXT PRIMARY KEY, hashes TEXT NOT NULL)""")
            yield db

    def execute(self, sql, args=()):
        with self.connect() as db:
            return [dict(row) for row in db.execute(sql, args)]

    @staticmethod
    def attempts_table(db):
        db.execute('''CREATE TABLE IF NOT EXISTS studio_attempts(
               logical_gid TEXT,attempt_gid TEXT PRIMARY KEY,ordinal INTEGER,UNIQUE(logical_gid,ordinal))''')

    @staticmethod
    def attempts(db):
        """Map a logical group to its most recent user-requested attempt."""
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_attempts'").fetchone():
            return {}
        return dict(db.execute("""SELECT a.logical_gid, a.attempt_gid FROM studio_attempts a
                                 WHERE a.ordinal=(SELECT MAX(b.ordinal) FROM studio_attempts b
                                                   WHERE b.logical_gid=a.logical_gid)"""))

    def rows(self):
        if not self.path.exists():
            return {}
        with self.connect() as db:
            db.execute('BEGIN')
            latest = self.attempts(db)
            rows = {r['gid']: dict(r) for r in db.execute(
                'SELECT jobs.*, job_refs.hashes FROM jobs LEFT JOIN job_refs USING (gid) ORDER BY updated DESC')}
            for logical, attempt in latest.items():
                require(logical in rows and attempt in rows and attempt.startswith(logical+'-R'),
                        '다시 제작한 영상의 원장 연결을 확인하세요.')
                rows[logical] = dict(rows[attempt], gid=logical, storage_gid=attempt)
            if latest:
                for (attempt,) in db.execute('SELECT attempt_gid FROM studio_attempts'):
                    rows.pop(attempt, None)
        return rows

    def claim(self, p, price, manifest=None, *, connection=None):
        from contextlib import nullcontext
        gid = p.get('attemptId', p['id'])
        try:
            with self.connect() if connection is None else nullcontext(connection) as db:
                if gid != p['id']:
                    # A new version. The film before it must still be the settled one the user saw.
                    self.attempts_table(db)
                    ordinal = int(gid.removeprefix(p['id']+'-R'))
                    before = self.attempts(db).get(p['id'], p['id'])
                    row = db.execute('SELECT job,result,stage,plan FROM jobs JOIN studio_review USING(gid) WHERE gid=?',
                                     (before,)).fetchone()
                    require(row and episode_run.settled(row, row['stage'], json.loads(row['plan']))
                            and int(before.partition('-R')[2] or 0) < ordinal,
                            '이전 영상의 기록이 바뀌었습니다. 비용을 다시 확인하세요.')
                    db.execute('INSERT INTO studio_attempts VALUES (?,?,?)', (p['id'], gid, ordinal))
                cursor = db.execute("""INSERT INTO jobs
                    SELECT ?,?,?,?,NULL,NULL,? WHERE NOT EXISTS (SELECT gid FROM jobs WHERE gid=?)""",
                    (gid, p['fingerprint'], json.dumps(p['shots']), price, time.time_ns(), legacy_id(gid)))
                require(cursor.rowcount == 1, '이미 제출 기록이 있는 묶음입니다. 진행 내역을 확인하세요.')
                if manifest is not None:
                    db.execute('INSERT INTO studio_review(gid,plan,stage,note) VALUES (?,?,?,?)',
                               (gid, json.dumps(manifest), '제출 중', ''))
                db.execute('INSERT INTO job_refs VALUES (?,?)',
                           (gid, json.dumps(p.get('hashes', {}), sort_keys=True)))
        except sqlite3.IntegrityError:
            raise ValueError('이미 제출 기록이 있는 묶음입니다. 진행 내역을 확인하세요.') from None

    def submitted(self, gid, job):
        self.execute('UPDATE jobs SET job=?,updated=? WHERE gid=?', (job, time.time_ns(), gid))

    def finished(self, gid, result):
        self.execute('UPDATE jobs SET result=?,updated=? WHERE gid=?',
                     (json.dumps(result, ensure_ascii=False), time.time_ns(), gid))


class Production:
    def __init__(self, *, connector=Higgsfield, output=OUTPUT, db=DB, process=process_video, scope=None):
        self.scope = dict(SCOPE if scope is None else scope)
        self.connector, self.output, self.ledger, self.process = connector, output, Ledger(db), process
        self.lock = threading.RLock()
        self.gate = threading.Condition(self.lock)
        self.files, self.tickets = {}, {}
        # Optional session ceiling from the launcher, independent of human approval.
        self.credit_caps = {}
        # Old two-step receipts remain narrow. Only a new phase-bound ticket can start production.
        self.recovery_policy = dict(REFERENCE_POLICY) if connector is Higgsfield else None
        self.reference_debit = None
        self.state = dict(busy=False, message='', error='', current='', completed=[], cost=0)

    def expire(self):
        for store in (self.files, self.tickets):
            for key in list(store):
                if store[key][0] < time.monotonic():
                    del store[key]

    def attach(self, name, data):
        with self.lock:
            self.expire()
            require(Path(name).name == name and Path(name).suffix.lower() in set.union(*EXT.values())
                    and 0 < len(data) <= 256 * 1024**2, '지원하는 자료 파일을 선택하세요.')
            require(sum(len(f[2]) for f in self.files.values()) + len(data) <= 768 * 1024**2,
                    '임시 자료 용량을 초과했습니다. 묶음을 줄여 주세요.')
            token = secrets.token_urlsafe(24)
            self.files[token] = (time.monotonic() + 1800, name, data)
            return {'attachment': token}

    def status(self):
        with self.lock:
            records = self.ledger.rows()
            entries = [dict(id=k, job=v['job'], cost=v['price'], result=json.loads(v['result'] or 'null'),
                            shots=json.loads(v['shots'] or '[]'), generated=bool(v['result']))
                       for k, v in records.items()]
            if entries and self.ledger.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='studio_review'"):
                progress = {r['gid']:r for r in self.ledger.execute('SELECT gid,stage,note,plan FROM studio_review')}
                for item in entries:
                    record = progress.get(records[item['id']].get('storage_gid',item['id']))
                    if record:
                        item.update(stage=record['stage'], note=record['note'])
                        saved = json.loads(record['plan'] or '{}')
                        item['generated'] = item['generated'] or bool(item['job'] and
                            saved.get('heldJob') == item['job'] and record['stage']=='씬 검수 보류'
                            and episode_run.raw_path(self,item['job']).is_file())
                        if saved.get('colorMatch'):
                            item['colorMatch'] = saved['colorMatch']
                        if not item['result']:
                            state = saved.get('splitReview') or saved.get('individual')
                            if state and state.get('job') == item['job'] and state.get('scope') == self.scope:
                                item['individual'] = individual_summary(state)
                                item['audioNotice'] = state['review'].get('audioNotice') or next(
                                    (v['audioNotice'] for v in state['cuts'].values() if v.get('audioNotice')), '')
            if entries and self.ledger.execute("SELECT 1 FROM sqlite_master WHERE name='human_review'"):
                choices={r['job']:json.loads(r['choice']) for r in self.ledger.execute('SELECT * FROM human_review')}
                for entry in entries:
                    entry['choice']=choices.get(entry['job'])
            state = dict(deepcopy(self.state), history=entries, output=str(self.output))
            if self.two_step and not state['busy']:
                waiting = reference_stage.waiting(self)
                if waiting:
                    state.update(referenceReview=reference_stage.summary(waiting), cost=waiting.spent,
                                 message='레퍼런스 준비 완료 · 영상 제작 승인 대기')
            return state

    @property
    def two_step(self):
        return (self.recovery_policy or {}).get('version') == 2

    def reference(self, request):
        with self.lock:
            return reference_stage.preview(self, request)

    def video(self, request):
        with self.lock:
            return reference_stage.authorize(self, request)

    def discard(self, request):
        with self.lock:
            return reference_stage.discard(self, request)

    def voices(self, request):
        with self.connector() as hf:
            if self.scope:
                project(hf, self.scope)
            return {'voices':voice_options(hf)}

    def cast(self, request):
        require(self.scope, '생성 설정에서 힉스필드 프로젝트와 저장 폴더를 먼저 선택하세요.')
        require(isinstance(request, dict) and set(request) == {'castKey', 'castSha256'}, '등록한 인물을 선택하세요.')
        entry = cast_entry({}, request, 'image')
        try:
            with self.connector() as hf:
                project(hf, self.scope)
                reader = Delivery(hf, self.scope, db_path=None)
                remote = reader.find_cast('character', entry)
                require(remote, '등록한 인물 사진을 찾지 못했습니다.')
                _, url = reader.read_cast(remote, entry, 'image')
                return {'url': url}
        except Exception:
            raise ValueError('등록한 원본과 일치하는 캐릭터시트를 열 수 없습니다. Assets의 1. Characters를 확인하세요.') from None

    def location(self, request):
        require(self.scope, '생성 설정에서 힉스필드 프로젝트와 저장 폴더를 먼저 선택하세요.')
        require(isinstance(request, dict) and set(request) == {'name'} and isinstance(request['name'], str),
                '등록한 장소를 선택하세요.')
        filename = LOCATION_FILES.get(unicodedata.normalize('NFC', request['name']))
        require(filename, '등록한 장소를 선택하세요.')
        try:
            with self.connector() as hf:
                return {'url': location_url(hf, self.scope, filename)}
        except Exception:
            # Never echo a service error containing a signed URL or private file name.
            raise ValueError('장소 사진을 열 수 없습니다. 힉스필드 연결과 Assets의 2. Locations를 확인하세요.') from None

    def validate(self, p, earlier, records, assets, connect, *, existing=None):
        gid = p['id']
        production = existing is not None
        require(not re.search(r'16:9\s*·\s*1080p\b', p['prompt'], re.I), f'{gid} 이전 해상도가 남아 있습니다. 새로고침 후 720p를 확인하세요.')
        require(not p.get('errors') and p['prompt'].strip(), f'{gid} 프롬프트를 확인하세요.')
        if 'finalPrompt' in p:
            # Only this short text goes to Higgsfield. Its tags must name the same attached files.
            def tagged(text):
                return set(re.findall(r'@(?:IMAGE|VIDEO|AUDIO)\d+', text.upper()))
            require(isinstance(p['finalPrompt'], str) and 0 < len(p['finalPrompt'].strip()) <= 12000
                    and tagged(p['finalPrompt']) == tagged(p['prompt']), f'{gid} 최종 프롬프트를 확인하세요.')
        require(type(p['duration']) in (int, float) and 2 <= p['duration'] <= p['limit']
                and p['shots'] and p['shots'][-1]['end'] <= p['duration'],
                f"{gid} 영상 길이는 마지막 여유를 포함해 2~{p['limit']}초여야 합니다.")
        require(all(type(p[k]) is int and 0 < p[k] <= 9999 for k in ('scene', 'sequence'))
                and gid == group_id(p, p['sequence'], production=production), '회차, 씬, 버전과 묶음 번호가 일치하지 않습니다.')
        require(not episode_run.submitted(p, records) and (legacy_id(gid) == gid or legacy_id(gid) not in records)
                and gid not in earlier,
                f'{gid} 제출 기록이 있습니다. 진행 내역을 확인하세요.')
        p['original'] = available_output(self.output, p)
        model = video_settings(p['limit'])['model']
        require(p.get('model',model) == model, f'{gid} 선택한 길이와 모델이 맞지 않습니다.')
        p['model'] = model
        muse = p['limit'] == 30
        p['seconds'] = max(4 if muse else 2, math.ceil(p['duration']))
        p['warnings'] = list(p.get('warnings', []))
        prev = group_id(p, p['sequence'] - 1, production=production) if p['sequence'] > 1 else ''
        linked = [r for r in p['refs'] if r.get('previous')]
        # A clip that does not carry on from the previous one is made without it.
        unlinked = p.get('previousLinked') is False and not linked
        require((p.get('previousId') or '') == prev and (unlinked or len(linked) == int(bool(prev)))
                and (not linked or (linked[0]['role'] == 'video' and linked[0]['tag'] == '@VIDEO1')),
                f'{gid} 같은 씬과 버전의 직전 묶음 {prev} 참조(@VIDEO1)를 확인하세요.')
        prior_original = (existing or {}).get(prev)
        if linked and prev not in earlier and not prior_original:
            row = records.get(prev) or records.get(legacy_id(prev))
            if row:
                done = json.loads(row['result']) if row['result'] else {}
                require(done.get('reviewed') and done.get('delivered') == len(json.loads(row['shots'])),
                        f'{gid} 직전 묶음 전체가 검수·전달된 뒤에만 연결할 수 있습니다.')
        if linked and 'previousCuts' in p:
            # IDs can be identical across layouts. Compare the actual approved cut sequence.
            row = records.get(prev) or records.get(legacy_id(prev))
            previous_cuts = earlier[prev]['shots'] if prev in earlier else json.loads(row['shots']) if row else None
            require(previous_cuts is None or p['previousCuts'] == previous_cuts,
                    f'{gid} 직전 묶음의 분할 지점이 기존 작업과 다릅니다. 기존 작업용 분할에서 이어갈 구간을 확인하세요.')
        if linked and prev in earlier:
            require(not linked[0].get('attachment'),
                    f'{gid} 함께 선택한 직전 묶음 {prev}의 결과를 사용하세요.')
        # New tags may be appended. Existing tag numbers must still identify
        # the same original files, including after a server restart.
        p['hashes'] = {}
        tags = set(re.findall(r'@(?:IMAGE|VIDEO|AUDIO)\d+', p['prompt'].upper()))
        counts = Counter()
        video_time = 0
        require(len(p['refs']) <= 70, f'{gid} 참조 한도는 이미지 50장, 음성 10개, 영상 10개입니다.')
        if production:
            studio_refs.bind(self, p, assets)
        for r in p['refs']:
            role = r['role']
            kind = 'image' if role == 'start_image' else role
            if p.get('stageVersion') and not r.get('attachment') and not r.get('castKey'):
                # Catch stale prompt cards before a missing key silently triggers a paid generation.
                actor = cast_identity(r, p)
                lead = actor in MAIN_ACTORS
                staff = actor in ('배달직원', '카페직원', '올리브영직원', '트랑(츄리닝)')
                require(not ((kind == 'audio' and lead)
                             or (r.get('category') == 'character' and (lead or staff))),
                        f'{gid} {actor} 공용 원본이 연결되지 않았습니다. 제작실을 새로고침하세요.')
            counts[kind] += 1
            tag = r['tag']
            require(kind in EXT and tag == '@' + kind.upper() + str(counts[kind]) and tag in tags,
                    f'{gid} {tag} 참조 순서가 맞지 않습니다.')
            tags.remove(tag)
            if role == 'start_image' and (muse or len(p['refs']) > 1):
                p['warnings'].append('다른 자료와 함께 사용하므로 첫 프레임은 일반 @IMAGE1 참조가 됩니다. 첫 화면이 고정되지 않습니다.')
                r['role'] = 'image'
            # Never trust a client-supplied job id, path or previously prepared hash.
            for key in ['asset', 'prior', 'inheritedMedia']:
                r.pop(key, None)
            if r.get('previous') and not r.get('attachment'):
                if prev in earlier:
                    r['prior'] = prev
                    video_time += earlier[prev]['seconds']
                elif prior_original:
                    r['prior'] = prev
                    video_time += prior_original['duration']
                else:
                    record = records.get(prev) or records.get(legacy_id(prev))
                    require(record and record['job'] and record['result'],
                            f'{gid} 직전 묶음 {prev}을 함께 선택하거나 참조 영상을 첨부하세요.')
                    r['prior'] = record['gid']
                    prior_length = json.loads(record['result'])['duration']
                    require(not muse or prior_length >= 4, 'Muse 참조 영상은 4초 이상이어야 합니다.')
                    video_time += prior_length
                    if r['prior'] != prev:
                        p['warnings'].append(f"이전 제작실의 45초 묶음 {r['prior']}을 직전 영상으로 연결합니다.")
                continue
            if production and r.get('previsSheet') and tag not in p.get('stageTags',[]):
                # A re-rendered browser canvas can differ by OS or font. Carry the exact
                # already-submitted sheet, using only IDs read from the local manifest.
                for old_id, old in existing.items():
                    manifest = old['manifest']
                    if (old_id.startswith(gid.rsplit('-G',1)[0]+'-G') and
                            int(old_id.rsplit('-G',1)[1]) < p['sequence'] and tag in manifest.get('stageTags',[])):
                        images = [m['value'] for m in manifest['mediaIds'] if m['role']=='image']
                        r['inheritedMedia'] = images[int(tag[6:])-1]
                        p['hashes'][tag] = json.loads(records[old_id]['hashes'])[tag]
                        break
                if r.get('inheritedMedia'):
                    continue
            if not r.get('attachment') and ('castKey' in r or 'castSha256' in r):
                source = cast_source(assets, r, kind, p, connect, self.scope)
                key = register(assets, p, r, source)
                r['asset'] = key
                p['hashes'][tag] = key if assets[key]['recipe'] else source['sha']
                continue
            if not r.get('url') and not r.get('attachment') and kind != 'video':
                require(r.get('category') and r.get('label'), f'{gid} {tag} 자료가 필요합니다.')
                source = None
                if r.get('realLocation') is True:
                    try:
                        source = location_source(connect(), self.scope, assets, r, missing_ok=production)
                    except ValueError as exc:
                        raise ValueError(f"{p['episode']}화 S#{p['scene']} · {r['label']} · {exc}") from None
                    if source:
                        verify_reference(source, False)
                    else:
                        r['realLocation'] = False
                        r['brief'] = (r.get('brief') or r.get('lookupTitle') or r['label']) + ' · Empty location without people.'
                        p['warnings'].append(f"{r['label']} 사진이 없어 장소 이미지를 준비합니다.")
                actor = cast_identity(r, p) if kind == 'audio' and 'speakerGroups' in p else None
                if actor in MAIN_ACTORS:
                    actor = None
                if production and actor and not r.get('voice'):
                    # No private voice elements as defaults. Select the same preset across
                    # this actor's groups, preferring a name match or a Korean voice.
                    if ('presets',) not in assets:
                        assets[('presets',)] = [v for v in voice_options(connect()) if v['voice_type']=='preset']
                    presets = assets[('presets',)]
                    require(presets, f'{actor}에 사용할 기본 음성을 찾지 못했습니다.')
                    def preference(v):
                        label = v.get('name') or ''
                        return (actor not in label, not re.search(r'[가-힣]|korean', label,re.I),
                                hashlib.sha256((actor+v['voice_id']).encode()).digest())
                    r['voice'] = min(presets,key=preference)
                key = register(assets, p, r, source, voice_actor=actor)
                r['asset'] = key
                p['hashes'][tag] = source['sha'] if source else key
                continue
            if r.get('attachment'):
                with self.lock:
                    entry = self.files.get(r['attachment'])
                require(entry, '첨부 시간이 지났습니다. 파일을 다시 선택하세요.')
                _, name, src = entry
                key = r['attachment']
            else:
                require(r.get('url'), f'{gid} {tag} 자료가 필요합니다.')
                src = local_asset(r['url'])
                key, name = str(src), src.name
            require(Path(name).suffix.lower() in EXT[kind], f'{tag} 파일 형식이 맞지 않습니다.')
            src_key = ('source', key)
            if src_key not in assets:
                blob = src.read_bytes() if isinstance(src, Path) else src
                assets[src_key] = dict(name=name, source=src, kind=kind, sha=hashlib.sha256(blob).hexdigest(),
                                       length=duration(src, kind) if kind in ('video','audio') else 0)
            if kind == 'video':
                assets[key] = assets[src_key]
            else:
                if r.get('realLocation') is True or r.get('previsSheet') is True:
                    verify_reference(assets[src_key], r.get('previsSheet') is True)
                key = register(assets, p, r, assets[src_key])
            r['asset'] = key
            if kind == 'video':
                if r.get('previous'):
                    # Reject a known studio export for a different scene or
                    # version. Arbitrary user-provided clip names are allowed.
                    match = re.match(r'^(E\d+-\d+[_-]S\d+(?:[_-](?:30|45|V2[_-]45)s)?[_-]G\d+)(?:[_.-]|$)', name)
                    if match:
                        require(match[1].replace('_', '-') in (prev, legacy_id(prev)),
                                f'{gid} 직전 묶음 {prev}에 맞는 영상 파일을 첨부하세요.')
                    require(assets[key]['length'] <= p['limit'] + 0.05,
                            f'{gid} 직전 영상이 {p["limit"]}초 버전보다 깁니다.')
                if muse:
                    require(assets[key]['length'] >= 4, 'Muse 참조 영상은 4초 이상이어야 합니다.')
                video_time += assets[key]['length']
            else:
                p['hashes'][tag] = assets[key]['sha'] if assets[key]['recipe'] else assets[src_key]['sha']
        require(not tags, f"{gid} 참조가 빠졌습니다. {', '.join(sorted(tags))}")
        max_img, max_audio, max_video = (20,5,5) if muse else (50,10,10)
        require(counts['image'] <= max_img and counts['audio'] <= max_audio and counts['video'] <= max_video
                and video_time <= p['limit'] + 0.05,
                f'{gid} 참조 한도는 이미지 {max_img}장, 음성 {max_audio}개, 영상 {max_video}개(합계 {p["limit"]}초)입니다.')
        validate_speakers(p)
        for r in p['refs']:
            if r['role'] == 'audio':
                p['hashes']['@VOICE:'+r['character']] = p['hashes'].pop(r['tag'])
        for step in range(1, p['sequence']):
            prior = group_id(p, step, production=production)
            if prior in earlier:
                inherited = earlier[prior]['hashes']
                # Clips priced together share people, places and props under one number. Each has its own
                # storyboard, and a clip made earlier may have used pictures that were replaced since.
                sheets = set(earlier[prior].get('stageTags') or [])
                changed = [tag for tag, sha in inherited.items()
                           if tag.startswith('@IMAGE') and tag not in sheets and p['hashes'].get(tag) != sha]
                require(not changed, f"{gid} 앞 묶음 {prior}과 같은 자료와 번호를 유지하세요. {', '.join(changed)}")
                require(all(tag not in sheets or p['hashes'][tag] != inherited[tag] for tag in p.get('stageTags') or []),
                        f'{gid} 앞 묶음의 구도표 대신 현재 묶음의 구도표를 지정하세요.')
            else:
                row = records.get(prior)
                if not row or (not row['result'] and prior not in (existing or {})) or not row['hashes']:
                    continue
                inherited = json.loads(row['hashes'])
            for tag, value in inherited.items():
                if tag.startswith('@VOICE:') and tag in p['hashes']:
                    require(p['hashes'][tag] == value, f'{gid} {tag[7:]} 음색이 앞 묶음과 다릅니다.')
        p['fingerprint'] = hashlib.sha256(json.dumps([gid, p['prompt'], p['shots'], p['seconds'],
            [(r['role'], r.get('prior') or r.get('inheritedMedia') or assets[r['asset']]['sha'])
             for r in p['refs']]], sort_keys=True).encode()).hexdigest()

    def collect_existing(self, episode=None, limit=None):
        if not self.scope or not self.output or not self.ledger.path.is_file():
            return
        from studio_rescue import sweep
        sweep(self, episode, limit)

    def prepare(self, request):
        require(request.get('reviewed') is True, '프리비즈에서 구도를 먼저 확인하세요.')
        check_disk(self.output)
        with self.lock:
            self.expire()
            require(not self.state['busy'], '이미 진행 중인 작업이 있습니다.')
            if self.two_step:
                require(not reference_stage.waiting(self),
                        '진행 내역에 준비된 레퍼런스가 있습니다. 검토를 마치거나 종료한 뒤 새로 준비하세요.')
        plans = deepcopy(request['plans'])
        seconds_limit = batch_limit(plans)
        production = request.get('phase') == 'production'
        if production:
            require(self.two_step, '최신 제작실을 사용하세요.')
        if 'workflow' in request or 'staging' in request or any(
                'stageVersion' in p or 'stageTags' in p or
                any(r.get('previsSheet') or r.get('realLocation') for r in p['refs']) for p in plans):
            validate_staging(request)
        if self.connector is Higgsfield or 'motionPolicy' in request:
            validate_motion(request)
        plans.sort(key=lambda p: (p['scene'], p['sequence']))
        ep = plans[0]['episode']
        require(re.fullmatch(r'[1-9][0-9]*-[1-9][0-9]*', ep), '회차 형식은 3-1처럼 입력하세요.')
        earlier, assets, prices, scenes, lines = {}, {}, {}, {}, []
        if production:
            self.collect_existing(ep, seconds_limit)
        records = self.ledger.rows()
        existing, blocked, notices = None, [], []
        if production:
            require(all(p['episode']==ep and p['id']==group_id(p,p['sequence']) for p in plans),
                    '같은 회차의 영상만 선택하세요.')
            validate_speaker_counts(plans)
            if seconds_limit == 45:
                episode_run.wan_plans(plans)
                episode_run.check_legacy_wan(self, plans, records)
            # An unresolved submission in a different scene must not prevent
            # independent scenes from receiving a price and their first approval.
            missing = set()
            for p in plans:
                for key in (p['id'],p.get('previousId')):
                    if key in records and not records[key]['result']:
                        missing.add(records[key].get('storage_gid',key))
            if missing and self.ledger.execute("SELECT 1 FROM sqlite_master WHERE name='studio_review'"):
                waiting = set()
                for row in self.ledger.execute("SELECT gid,plan FROM studio_review WHERE stage NOT IN ('씬 검수 보류','생성 거절')"):
                    if row['gid'] not in missing:
                        continue
                    saved = json.loads(row['plan'])
                    if saved.get('production') and saved.get('scope') == self.scope:
                        waiting.add(saved['id'])
                # A clip waits only for itself or for a film it really attaches.
                for p in sorted(plans, key=lambda p: p['sequence']):
                    if p['id'] in waiting or any(r.get('previous') for r in p['refs']) and p.get('previousId') in waiting:
                        waiting.add(p['id'])
                blocked = [dict(id=p['id'],scene=p['scene'],reason='이전 제출 기록 확인 필요')
                           for p in plans if p['id'] in waiting]
                plans = [p for p in plans if p['id'] not in waiting]
            # One scene with a changed cut plan or a missing master must not refuse the others.
            existing, fresh, refused = {}, [], None
            for number in dict.fromkeys(p['scene'] for p in plans):
                group = [p for p in plans if p['scene'] == number]
                try:
                    found, new = episode_run.originals(self, group, records)
                except (ValueError, RuntimeError, OSError) as exc:
                    refused = refused or exc
                    blocked += [dict(id=p['id'],scene=number,reason=str(exc)[:300]) for p in group]
                    continue
                existing.update(found)
                fresh += new
            if refused and not fresh and not existing:
                raise refused
            if request.get('useHeld') is not True:
                # The user decides whether a clip that failed review may guide the next one.
                stop = {}
                for p in fresh:
                    before = existing.get(p.get('previousId'))
                    if before and any(r.get('previous') for r in p['refs']) and episode_run.held(self, before):
                        stop[p['scene']] = min(p['sequence'], stop.get(p['scene'], p['sequence']))
                out = [p for p in fresh if p['sequence'] >= stop.get(p['scene'], math.inf)]
                blocked += [dict(id=p['id'],scene=p['scene'],held=True,
                                 reason='앞 영상이 검수에서 보류된 상태입니다. 참조로 쓸지 먼저 선택하세요.') for p in out]
                fresh = [p for p in fresh if p not in out]
            plans = fresh
            if not plans:
                return dict(ticket=None,reused=[],blocked=blocked,model=video_settings(seconds_limit)['model'],
                            total=0,referenceCost=0,videoCost=0,
                            reserve=0,lines=[],assets=[],limit=seconds_limit,output=str(self.output),**SETTINGS)
        with ExitStack() as stack:
            hf = title = None
            def connect():
                nonlocal hf, title
                if hf is None:
                    hf = stack.enter_context(self.connector())
                    title = project(hf, self.scope)
                return hf
            for p in plans:
                require(p['episode'] == ep, '한 번에 한 회차만 승인할 수 있습니다.')
                self.validate(p, earlier, records, assets, connect, existing=existing)
                earlier[p['id']] = p
            validate_speaker_counts(plans)
            assets = {k:a for k,a in assets.items() if isinstance(k,str)}
            connect()
            root = folder(hf, self.scope, ep + '화')
            for p in plans:
                scene = 'S#' + str(p['scene'])
                if scene not in scenes:
                    scenes[scene] = folder(hf, self.scope, scene, root) if root else None
                    again = [q for q in plans if q['scene'] == p['scene'] and q.get('attemptId')]
                    if again and scenes[scene]:
                        # Another computer may already have used the next number.
                        from studio_rescue import folder_jobs
                        names = [r.get('name') or '' for r in folder_jobs(hf, self.scope, scenes[scene], p['model'])]
                        for q in again:
                            taken = [int(m[1]) for n in names if (m := re.fullmatch(re.escape(q['id'])+r'-R(\d+)', n.strip()))]
                            q['attemptId'] = f"{q['id']}-R{max([int(q['attemptId'].rpartition('-R')[2]), *(n+1 for n in taken)]):02d}"
                if p.get('previousId') in (existing or {}):
                    require(existing[p['previousId']]['manifest']['target']==scenes[scene],
                            f'{scene} 직전 영상과 힉스필드 씬 폴더가 일치하지 않습니다.')
                sec = p['seconds']
                if sec not in prices:
                    prices[sec] = estimate(hf, 'video', dict(video_settings(seconds_limit), duration=sec))[0]
                lines.append(dict(id=p['id'], original=p['original'], seconds=sec, cost=prices[sec],
                                  warnings=p['warnings'], newFolder=not scenes[scene]))
            batch = Pipeline(self,hf)
            batch.production = production
            asset_rows = batch.preview(assets, ep)
            if production:
                studio_refs.record(self, plans, assets, asset_rows)
                from studio_rescue import unknown_videos
                for number in dict.fromkeys(p['scene'] for p in plans):
                    note = unknown_videos(self, hf, scenes['S#'+str(number)], plans[0]['model'])
                    if note:
                        notices.append(f'S#{number} · {note}')
        token = secrets.token_urlsafe(32)
        total = round(sum(x['cost'] for x in lines + asset_rows), 6)
        with self.lock:
            require(not self.state['busy'], '다른 작업이 시작되었습니다.')
            cap = self.credit_caps.get((ep, seconds_limit))
            reserve = max(prices.values())
            if cap is not None:
                require(total <= cap, f'예상 합계 {total:g}크레딧이 이번 실행의 남은 상한 {cap:g}크레딧을 초과합니다.')
                reserve = round(cap - total, 6)
                lines[0]['warnings'] = [*lines[0]['warnings'],
                    f'이번 {ep}화 {seconds_limit}초에는 기본값 대신 지정 상한 {cap:g}크레딧을 적용합니다. 추가 여유는 {reserve:g}크레딧입니다. 유료 영상 수정은 사용하지 않습니다.']
            ticket = (time.monotonic() + 900, plans, assets, total, {x['id']:x['cost'] for x in lines})
            self.tickets[token] = (*ticket,'production') if production else ticket
        return dict(ticket=token, total=total, assets=asset_rows, model=plans[0]['model'], project=title,
                    reused=[],remade=[p['id'] for p in plans if p.get('attemptId')],blocked=blocked,notices=notices,
                    referenceCost=round(sum(x['cost'] for x in asset_rows),6),
                    videoCost=round(sum(x['cost'] for x in lines),6),
                    reserve=0 if production else reserve, output=str(self.output), lines=lines, limit=seconds_limit,
                    resolution=SETTINGS['resolution'], aspect_ratio=SETTINGS['aspect_ratio'])

    def approve(self, request):
        with self.lock:
            self.expire()
            ticket = self.tickets.get(request.get('ticket'))
            require(ticket and request.get('approved') is True and request.get('reviewed') is True,
                    '만료되었거나 승인하지 않은 요청입니다. 다시 검토하세요.')
            _, plans, assets, total, prices, *mode = ticket
            production = mode==['production']
            todo = {k:a for k,a in assets.items() if studio_refs.pending(a)} if production else {}
            if request.get('phase') == 'assets':
                cost = round(sum(a['quoteCost'] for a in todo.values()), 6)
                require(todo and request.get('limit') == cost, '현재 견적 금액으로 이미지를 제작하세요.')
                names = {}
                for p in plans:
                    for r in p['refs']:
                        if r.get('asset') in todo and r.get('refId'):
                            names.setdefault(r['asset'], set()).add(r['refId'])
                self.start(studio_refs.make, self, todo, names, cost)
                self.tickets.clear()
                self.files.clear()
                return {'started': True}
            require(not todo, f'준비되지 않은 이미지·음성이 {len(todo)}개 있습니다. 먼저 제작하세요.')
            if production:
                require(self.two_step and request.get('phase')=='production' and request.get('limit')==total,
                        '현재 견적 금액으로 제작을 시작하세요.')
                seconds = plans[0]['limit']
                if seconds == 45 or 'seconds' in request or 'model' in request:
                    require(request.get('seconds') == seconds and request.get('model') == plans[0]['model'],
                            '견적과 제작 모델이 다릅니다. 선택한 버전의 비용을 다시 확인하세요.')
            elif self.two_step:
                require(request.get('phase') == 'references', '레퍼런스 제작을 먼저 승인하세요.')
            else:
                require(request.get('phase')!='production', '새 제작 견적이 필요합니다.')
            limit = request['limit']
            require(type(limit) in (int, float) and math.isfinite(limit) and limit >= total,
                    '예상 크레딧 이상의 상한을 입력하세요.')
            cap = self.credit_caps.get((plans[0]['episode'], plans[0]['limit']))
            if cap is not None:
                require(limit <= cap, f'이번 실행에 남은 상한은 {cap:g}크레딧입니다.')
            records = self.ledger.rows()
            if production and plans[0]['limit'] == 45:
                episode_run.check_legacy_wan(self, plans, records)
            require(not any(episode_run.submitted(p, records) or legacy_id(p['id']) != p['id'] and legacy_id(p['id']) in records
                            for p in plans), '이미 제출한 묶음입니다.')
            if self.recovery_policy:
                require(not self.state['busy'], '이미 진행 중인 작업이 있습니다.')
                check_disk(self.output)
                receipt = ApprovedRun.capture(self, plans, assets, limit, total, prices=prices,production=production)
                self.start(self._approved_worker, receipt)
            else:
                self.start(self.run_batch, plans, assets, limit)
            self.tickets.clear()
            self.files.clear()
            return {'started': True}

    def resume(self, request):
        with self.lock:
            row = self.ledger.rows().get(request['id'])
            require(row and row['job'] and not row['result'], '이어받을 미완료 작업이 없습니다.')
            if '-45s-' in row['gid']:
                require('-V2-45s-G' in row['gid'] and self.ledger.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_review'"),
                    '이전 버전의 영상은 기존 기록에 보존됩니다.')
                saved = self.ledger.execute('SELECT plan FROM studio_review WHERE gid=?', (row.get('storage_gid',row['gid']),))
                require(saved and episode_run.wan_master(json.loads(saved[0]['plan']), row['gid'], self.scope),
                        '이전 버전의 영상은 기존 기록에 보존됩니다.')
            self.start(self.resume_job, row)
            return {'started': True}

    def control(self, run_id, mode):
        with self.lock:
            require(run_id and self.state.get('runId') == run_id and self.state['busy'], '작업 상태가 바뀌었습니다. 다시 확인하세요.')
            require(mode in ('pause', 'continue', 'cancel') and self.state['control'] != 'cancel', '요청할 수 없는 상태입니다.')
            require(mode == 'cancel' or (mode == 'continue') == (self.state['control'] == 'pause'), '진행 상태를 다시 확인하세요.')
            if self.active_run:
                with self.ledger.connect() as db:
                    db.execute('CREATE TABLE IF NOT EXISTS studio_control(digest TEXT PRIMARY KEY, mode TEXT)')
                    db.execute('INSERT OR REPLACE INTO studio_control VALUES (?,?)', (self.active_run.key, mode))
            self.state.update(control=mode)
            self.gate.notify_all()
            return dict(control=mode)

    def checkpoint(self):
        with self.gate:
            while self.state.get('control') == 'pause':
                self.state['paused'] = True
                self.gate.wait()
            self.state['paused'] = False
            if self.state.get('control') == 'cancel':
                self.state['cancelled'] = True
                raise RuntimeError('남은 작업을 취소했습니다. 이미 제출한 작업은 유지됩니다.')

    def start(self, function, *args):
        check_disk(self.output)
        require(not self.state['busy'], '이미 진행 중인 작업이 있습니다.')
        self.active_run = args[0] if args and isinstance(args[0], ApprovedRun) else None
        self.state.update(busy=True, runId=secrets.token_hex(12), control='continue', paused=False, cancelled=False, error='', current='', message='연결 중', completed=[], total=0, cost=0)
        def worker():
            try:
                function(*args)
                if self.active_run and self.active_run.data.get('phase') == 'production':
                    self.update(message='영상 제작 완료')
                elif function is studio_refs.make:
                    self.update(message='이미지·음성 준비 완료')
                elif not (self.two_step and reference_stage.waiting(self)):
                    self.update(message='작업 완료 · 저장 및 업로드 내역을 확인하세요.')
            except (RuntimeError, ValueError, OSError) as exc:
                self.update(error=str(exc), message='중단됨')
            except Exception as exc:
                self.update(error=f'응답을 처리하지 못했습니다. {type(exc).__name__} · 진행 내역을 확인하세요.', message='중단됨')
            finally:
                self.update(busy=False)
        self.thread = threading.Thread(target=worker, daemon=False)
        self.thread.start()

    def update(self, **fields):
        with self.lock:
            self.state.update(fields)

    def collect(self, hf, gid, shots, job):
        self.update(current=gid, message='생성 상태 확인 중')
        def notify(msg):
            self.update(message=msg)
        url = wait_result(hf, job, notify)
        result = self.process(url, self.output, gid, shots, progress=notify)
        self.ledger.finished(gid, result)
        with self.lock:
            self.state['completed'].append(gid)

    def resume_job(self, row):
        with self.connector() as hf:
            project(hf, self.scope)
            pipeline = Pipeline(self, hf)
            saved = self.ledger.execute('SELECT plan FROM studio_review WHERE gid=?', (row.get('storage_gid',row['gid']),))
            if not saved:
                # An old ticket did not authorize an upload or a repair.
                self.collect(hf, row['gid'], json.loads(row['shots']), row['job'])
                return
            with tempfile.TemporaryDirectory(dir=self.output, prefix='.studio-retry-') as tmp:
                pipeline.collect(json.loads(saved[0]['plan']), row['job'], Path(tmp))

    def restore_approved(self, episode=None, seconds=None, *, controlled_only=False):
        """Called on a successful local bind, never by a browser-supplied job or plan."""
        with self.lock:
            if not self.recovery_policy or self.state['busy']:
                return False
            saved = None
            if self.ledger.path.is_file():
                with self.ledger.connect() as db:
                    if db.execute("SELECT 1 FROM sqlite_master WHERE name='studio_control'").fetchone():
                        saved = db.execute("SELECT digest,mode FROM studio_control JOIN studio_runs USING(digest) WHERE state='active' AND mode IN ('pause','cancel')").fetchone()
                        if saved and saved['mode'] == 'cancel':
                            db.execute("UPDATE studio_runs SET state='held',body=NULL WHERE digest=? AND state='active'", (saved['digest'],))
                            db.execute("DELETE FROM studio_inputs")
                            self.state.update(cancelled=True)
                            return False
            if controlled_only and not saved:
                return False
            receipt = ApprovedRun.load(self, episode, seconds)
            if not receipt or (seconds is not None and receipt.data['seconds'] != seconds):
                return False
            data = receipt.data
            scope = data['episode'], data['seconds']
            if scope in self.credit_caps:
                self.credit_caps[scope] = round(self.credit_caps[scope] - receipt.spent, 6)
            self.start(self._approved_worker, receipt)
            if saved:
                self.state.update(control='pause')
            return True

    def _approved_worker(self, receipt):
        self.update(cost=receipt.spent, message='승인한 회차와 기존 제출 기록 확인 중')
        try:
            data = receipt.data
            self.update(total=len(data['plans']) if data.get('phase') == 'production' else 0)
            if hasattr(self, 'gate'):
                self.checkpoint()
            self.run_batch(data['plans'], data['assets'], data['cap'], receipt)
        except PendingTransfer:
            if self.state.get('control') == 'cancel':
                receipt.finish('held')
            # The same approval remains active, with a bounded restart count.
            raise
        except Exception:
            # A killed process leaves the journal intact. Never turn a deliberate
            # quality hold or ambiguous payment into another auto-submission.
            receipt.finish('held')
            raise
        if data.get('phase') != 'references':
            receipt.finish('done')

    def run_batch(self, plans, assets, limit, receipt=None):
        from traceback import walk_tb
        from urllib.error import URLError

        def transient_transfer(exc):
            # Only retry a verified transfer during preparation or collection.
            # A similar message from submission, quoting or review is unsafe.
            frames = [(frame.f_globals.get('__name__'), frame.f_code.co_name)
                      for frame, _ in walk_tb(exc.__traceback__)]
            if (('studio_pipeline', 'prepare_assets') not in frames
                    and not (receipt and ('studio_pipeline', 'collect') in frames)):
                return False
            origin = frames[-1]
            cause = exc.__context__
            if origin == ('studio_media', '_download'):
                if getattr(cause, 'code', None) in (502, 503, 504, 520, 522, 524):
                    return True
                reason = cause.reason if isinstance(cause, URLError) else cause
                return isinstance(reason, (TimeoutError, ConnectionResetError, ConnectionAbortedError))
            if frames[-2:] == [('studio_delivery', '_upload'), ('studio_delivery', '_check')] and re.search(
                    r'업로드 실패 \(HTTP (?:502|503|504|520|522|524)\)\. 로컬 원본은 보존됩니다\.$', str(exc)):
                return True
            if origin not in (('studio_delivery', '_upload'), ('studio_delivery', '_read_cast_file'),
                              ('studio_delivery', '_same_upload'), (__name__, 'upload')):
                return False
            return (isinstance(cause, (requests.Timeout, requests.ConnectionError))
                    and not isinstance(cause, (requests.exceptions.SSLError, requests.exceptions.ProxyError)))

        with self.connector() as hf:
            project(hf, self.scope)
            batch = Pipeline(self, hf, limit)
            spent_before = receipt.spent if receipt else 0
            if receipt:
                batch.spent = spent_before
                batch.record_reservation = receipt.charge
                if self.two_step:
                    require(receipt.data.get('phase') in ('references','video','production'), '제작 승인이 필요합니다.')
                    batch.reference_run = receipt
                    batch.production = receipt.data['phase']=='production'
                    if receipt.data['phase'] == 'references':
                        # Keep the video estimate inside the shared ceiling even if an image needs repair.
                        batch.cap = round(limit - sum(receipt.data['prices'].values()), 6)
                if len({p.get('scene') for p in plans}) > 1:
                    batch.scene_by_id = {p['id']: p['scene'] for p in plans}
                    batch.held_scenes = {}
                    batch.render_slots = min(3, len(set(batch.scene_by_id.values())))
                    batch.inflight = {}
                    batch.wait_for_any = True
            approved = deepcopy((plans, assets))
            def continue_run():
                if self.two_step and receipt and receipt.data['phase'] == 'references':
                    records = self.ledger.rows()
                    require(not any(p['id'] in records or legacy_id(p['id']) in records for p in plans),
                            '이미 제출된 묶음이 있어 레퍼런스 준비를 중단했습니다.')
                pending = receipt.remaining(batch) if receipt else plans
                if pending:
                    batch.run(pending, assets)
                if getattr(batch, 'held_scenes', None):
                    held = ' / '.join(f'S#{s} · {note[:260]}' for s, note in batch.held_scenes.items())
                    if batch.production:
                        raise ValueError('회수 또는 확인이 필요한 씬이 있습니다. ' + held)
                    raise ValueError('독립 씬 처리 완료 · 검수 보류 묶음은 후속 참조에서 제외했습니다. ' + held)
            try:
                delays = [0, 3, 15] if receipt else [0]
                while True:
                    try:
                        continue_run()
                        break
                    except (ValueError, RuntimeError) as exc:
                        if not transient_transfer(exc) or (plans, assets) != approved:
                            raise
                        records = self.ledger.rows()
                        if not receipt and any(p['id'] in records or legacy_id(p['id']) in records for p in plans):
                            raise
                        if self.ledger.execute("SELECT 1 FROM studio_tasks WHERE job IS NULL OR trim(job)='' LIMIT 1"):
                            raise
                        if receipt:
                            receipt.transfer_interrupted(str(exc))
                        for asset in assets.values():
                            source = asset if asset['kind'] == 'video' else asset.get('source')
                            if source:
                                payload(source)
                        if not delays:
                            if receipt and receipt.epoch < 3:
                                raise PendingTransfer('전송 대기 중 · 연결이 복구되면 실행기를 다시 열어 같은 승인을 이어받으세요.') from None
                            raise
                        self.update(message='전송 일시 중단 · 기존 제출 내역과 남은 상한으로 재시도합니다.')
                        delay = delays.pop(0)
                        if delay:
                            time.sleep(delay)
                        # Retain the same budget, paid job IDs and delivery receipts.
                        batch.ready.clear()
            finally:
                # Preserve the unspent remainder for separately reviewed scenes in this session.
                scope = (plans[0]['episode'], plans[0]['limit'])
                with self.lock:
                    if scope in self.credit_caps:
                        self.credit_caps[scope] = round(self.credit_caps[scope] - (batch.spent - spent_before), 6)
