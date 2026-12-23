"""Loopback-only production studio. Run with --episode 3-1 --script <path> to start a dry draft."""
import argparse
import base64
import json
import math
from pathlib import Path
import re
import secrets
import sys
import threading
import time
from urllib.parse import unquote
import webbrowser

import requests
import uvicorn
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.responses import FileResponse, JSONResponse, PlainTextResponse
from starlette.routing import Route

from studio_production import Production, DIRECTION_POLICY, REFERENCE_POLICY, SETTINGS, STAGING, WEB, batch_limit, require, validate_motion, validate_staging
import studio_refs
from studio_pipeline import video_settings

PORT = 48317
RESCUE = frozenset({'rescueList', 'rescueQuote', 'rescueCollect', 'rescueStart', 'rescueLink'})
ORIGIN = f'http://127.0.0.1:{PORT}'
FORMAT = {'.hwp', '.hwpx', '.txt', '.md'}
MAX_DRAFT = 20 * 1024**2
VOICE_POLICY = 'episode-v1'
CAST_POLICY = 'cast-v1'
PROP_POLICY = 'single-nb3-v1'
INDIVIDUAL_POLICY = 'reviewed-cuts-v1'
VIDEO_POLICY = REFERENCE_POLICY['video']
PREFLIGHT_POLICY = REFERENCE_POLICY['preflight']
NO_STORE = {'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin'}


import hashlib
import shutil

# Read once at start. The launcher compares it with the files to notice an outdated server.
def code_stamp():
    files = sorted(Path(__file__).resolve().parent.glob('studio_*.py'))
    return hashlib.sha256(b''.join(f.name.encode() + f.read_bytes() for f in files)).hexdigest()[:16]
BUILD = code_stamp()

def review_file(runner, body, save):
    gid, job = body.get('id'), body.get('job')
    require(isinstance(gid,str) and re.fullmatch(r'E[0-9-]+-S[0-9]+-30s-G[0-9]+',gid), '영상 번호를 확인하세요.')
    rows = runner.ledger.execute("SELECT j.job,r.plan,r.stage FROM jobs j JOIN studio_review r USING(gid) WHERE j.gid=? AND j.result IS NULL",(gid,))
    require(rows and job and rows[0]['job']==job and '보류' in rows[0]['stage'], '검수 상태가 바뀌었습니다. 다시 열어 주세요.')
    plan=json.loads(rows[0]['plan'])
    root=runner.output/'검토용 원본'
    root.mkdir(exist_ok=True)
    require(root.resolve().parent==runner.output.resolve() and re.fullmatch('[a-f0-9-]{36}',job),'원본 위치를 확인하세요.')
    source=root/f'{job}.mp4'
    sha=(plan.get('individual') or {}).get('sha')
    if not source.exists():
        from studio_production import wait_result
        import tempfile
        with runner.connector() as hf:
            url=wait_result(hf,job,lambda _:None)
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            f=Path(tmp)/'video.mp4'
            with requests.get(url,timeout=60,stream=True) as res:
                res.raise_for_status()
                with f.open('wb') as out:
                    for chunk in res.iter_content(1024*1024):
                        out.write(chunk)
            require(b'ftyp' in f.read_bytes()[:40], '원본 영상을 확인할 수 없습니다.')
            f.replace(source)
    require(source.resolve().parent==root.resolve() and (not sha or hashlib.sha256(source.read_bytes()).hexdigest()==sha),'검수본과 원본이 달라 확인이 필요합니다.')
    if not save:
        return FileResponse(source, media_type='video/mp4', headers=NO_STORE)
    mode=body.get('mode')
    note=body.get('note','')
    at=body.get('at',0)
    require(mode in ('keep','fix','later') and isinstance(note,str) and len(note)<=1000 and isinstance(at,(float,int)) and 0<=at<=40,'선택과 메모를 확인하세요.')
    folder=runner.output/'검수 선택'
    folder.mkdir(exist_ok=True)
    require(folder.resolve().parent==runner.output.resolve(),'저장 위치를 확인하세요.')
    target=folder/f'{gid}_{job}.mp4'
    with runner.lock:
        require(not runner.state['busy'],'진행 중인 작업이 끝나면 저장하세요.')
        if mode=='keep' and not target.exists():
            import tempfile
            with tempfile.TemporaryDirectory(dir=folder) as tmp:
                f=Path(tmp)/'copy.mp4'
                shutil.copyfile(source,f)
                f.rename(target)
        record=dict(mode=mode,note=note,at=at,file=str(target) if mode=='keep' else '')
        with runner.ledger.connect() as db:
            db.execute('CREATE TABLE IF NOT EXISTS human_review(job TEXT PRIMARY KEY, choice TEXT)')
            db.execute('INSERT OR REPLACE INTO human_review VALUES (?,?)',(job,json.dumps(record,ensure_ascii=False)))
        return record

def prompt_edits(runner, body):
    """Prompt wording the user changed. Kept beside the production records, not only in one browser."""
    changes = body.get('changes', {})
    require(isinstance(changes, dict) and len(changes) <= 300 and all(
        re.fullmatch(r'production-edit(-v2)?:E[\w-]{1,60}:\d{1,10}', k) and (v is None or isinstance(v, str) and len(v) <= 60000)
        for k, v in changes.items()), '저장할 프롬프트를 확인하세요.')
    with runner.lock, runner.ledger.connect() as db:
        db.execute('CREATE TABLE IF NOT EXISTS studio_edits(key TEXT PRIMARY KEY, text TEXT, updated INTEGER)')
        for key, text in changes.items():
            db.execute('INSERT OR REPLACE INTO studio_edits VALUES (?,?,?)', (key, text, time.time_ns()))
        # A reset stays as an empty row, so another browser also drops its old wording.
        return dict(edits={r['key']: r['text'] for r in db.execute('SELECT key,text FROM studio_edits')})


def make_app(runner, port=PORT):
    host = f'127.0.0.1:{port}'
    token = secrets.token_urlsafe(32)
    drafts = {}
    if isinstance(runner, Production):
        runner.recovery_policy = dict(REFERENCE_POLICY)
    calls = dict(prepare=runner.prepare, approve=runner.approve, resume=runner.resume, voices=runner.voices,
                 location=runner.location)
    if isinstance(runner, Production):
        calls.update(reference=runner.reference,video=runner.video,discard=runner.discard)
    if isinstance(runner, Production):
        calls['edits'] = lambda body: prompt_edits(runner, body)
    if hasattr(runner, 'configure'):
        calls['configure'] = runner.configure
    if hasattr(runner, 'cast'):
        calls['cast'] = runner.cast

    async def api(req):
        # Browser connection from the published Windows studio only.
        pages = 'https://seoultechsigmak.github.io'
        if req.headers.get('origin') != pages or sys.platform not in ('win32','darwin'):
            return await dispatch(req)
        action = req.path_params['action']
        if req.headers.get('host') != host or action not in RESCUE | studio_refs.ACTIONS | {
                'session','status','stop','direction','pickupList','pickupQuote','pickupStart','pickupVideo','pickupPick','pickupStill','pickupExport','configure','attachment','prepare','voices','cast','location',
                'reference','approve','video','discard','resume','edits'}:
            return PlainTextResponse('Forbidden', 403)
        headers = {'Access-Control-Allow-Origin': pages, 'Vary': 'Origin',
                   'Cache-Control': 'no-store'}
        if req.method == 'OPTIONS':
            headers.update({'Access-Control-Allow-Methods': 'GET, POST',
                            'Access-Control-Allow-Headers': 'Content-Type, X-Studio-Client, X-Studio-Token, X-Name',
                            'Access-Control-Allow-Private-Network': 'true'})
            return PlainTextResponse('', 204, headers=headers)
        if (req.headers.get('x-studio-client') != 'windows-v1'
                or req.headers.get('referer') != pages + '/korean-drama-ep01-studio/'):
            return PlainTextResponse('Forbidden', 403)
        response = await dispatch(req, pages)
        response.headers.update(headers)
        return response

    async def dispatch(req, allowed=None):
        action = req.path_params['action']
        origin = allowed or 'http://' + host
        if (req.headers.get('host') != host or req.headers.get('origin', origin) != origin
                or (action in ('location', 'cast', 'reference', 'video', 'discard') and req.headers.get('origin') != origin)):
            return PlainTextResponse('Forbidden', 403, headers=NO_STORE)
        req.app.state.last_active = time.monotonic()
        if req.method == 'GET' and action == 'session':
            return JSONResponse(dict(app='studio-approval-1', build=BUILD, workflow='studio-7', productionLimits=[30,45], rescuePolicy='rescue-v1', voicePolicy=VOICE_POLICY, castPolicy=CAST_POLICY,
                                     staging=STAGING, propPolicy=PROP_POLICY, referencePolicy=studio_refs.POLICY, individualPolicy=INDIVIDUAL_POLICY,
                                     videoPolicy=VIDEO_POLICY, motionPolicy=VIDEO_POLICY, preflightPolicy=PREFLIGHT_POLICY, directionPolicy=DIRECTION_POLICY, token=token,
                                     launchBudget=getattr(runner,'launch_budget',None)),
                                headers=NO_STORE)
        if req.method != 'POST' or not secrets.compare_digest(req.headers.get('x-studio-token', ''), token):
            return PlainTextResponse('Forbidden', 403, headers=NO_STORE)
        try:
            size = int(req.headers.get('content-length', '-1'))
            maximum = {'attachment': 256 * 1024**2, 'draft': MAX_DRAFT, 'location': 1024,
                       'cast': 1024}.get(action, 8 * 1024**2)
            require(0 <= size <= maximum, '전송할 파일 크기를 확인하세요.')
            if action == 'status':
                result = await run_in_threadpool(runner.status)
            elif action in RESCUE:
                require(req.headers.get('origin') == origin, '요청 출처를 확인하세요.')
                body = await req.json()
                require(isinstance(body,dict), '요청을 확인하세요.')
                import studio_rescue
                result = await run_in_threadpool(studio_rescue.handle, runner, action, body)
            elif action in studio_refs.ACTIONS:
                require(req.headers.get('origin') == origin, '요청 출처를 확인하세요.')
                body = await req.json()
                require(isinstance(body,dict), '요청을 확인하세요.')
                result = await run_in_threadpool(studio_refs.handle, runner, action, body)
            elif action in ('direction','pickupList','pickupQuote','pickupStart','pickupVideo','pickupPick','pickupStill','pickupExport'):
                require(req.headers.get('origin') == origin, '요청 출처를 확인하세요.')
                body = await req.json()
                require(isinstance(body,dict), '요청을 확인하세요.')
                if action == 'direction':
                    import studio_acting
                    result = await run_in_threadpool(studio_acting.create, runner, body)
                else:
                    import studio_pickups
                    result = await run_in_threadpool(studio_pickups.handle, runner, action, body)
                    if action == 'pickupVideo':
                        return result
            elif action in ('reviewfilm','decision'):
                require(req.headers.get('origin') == origin, '요청 출처를 확인하세요.')
                result = await run_in_threadpool(review_file,runner,await req.json(),action=='decision')
                if action=='reviewfilm':
                    return result
            elif action == 'stop':
                require(req.headers.get('origin') == origin, '요청 출처를 확인하세요.')
                body = await req.json()
                result = runner.control(body.get('runId'), body.get('mode'))
            elif action == 'quit':
                require(req.headers.get('origin') == origin, '요청 출처를 확인하세요.')
                with runner.lock:
                    require(not runner.state['busy'], '진행 중인 작업이 있어 종료하지 않았습니다.')
                    req.app.state.server.should_exit = True
                result = dict(closing=True)
            elif action == 'attachment':
                result = runner.attach(unquote(req.headers['x-name']), await req.body())
            elif action == 'draft':
                name, ep = unquote(req.headers['x-name']), req.headers['x-episode']
                require(Path(name).name == name and Path(name).suffix.lower() in FORMAT and
                        re.fullmatch(r'[1-9][0-9]*-[1-9][0-9]*', ep), '대본 형식이나 회차를 확인하세요.')
                drafts.clear()
                key = secrets.token_urlsafe(24)
                drafts[key] = (time.monotonic() + 600, dict(name=name, episode=ep,
                               content=base64.b64encode(await req.body()).decode('ascii')))
                result = dict(key=key)
            elif action == 'import':
                key = (await req.json())['key']
                expiry, result = drafts.pop(key, (0, None))
                require(expiry > time.monotonic(), '대본 전달 시간이 지났습니다. 다시 불러오세요.')
            else:
                require(action in calls and req.headers.get('origin') == origin, '지원하지 않는 요청입니다.')
                body = await req.json()
                require(isinstance(body, dict), '요청 형식을 확인하세요.')
                if action == 'prepare':
                    limit = batch_limit(body.get('plans'))
                    settings = {**SETTINGS, **video_settings(limit)}
                    if limit == 45:
                        require(body.get('phase') == 'production' and body.get('seconds') == limit
                                and body.get('model') == settings['model'] and body.get('generate_audio') is True
                                and all(p.get('promptVersion') == 2 for p in body['plans']),
                                'Happy Wan 45초 제작실을 새로고침하고 버전 2 프롬프트를 선택하세요.')
                    require(all(body.get(k) == settings[k] for k in ('resolution', 'aspect_ratio')),
                            '화면과 생성 설정이 다릅니다. 새로고침하고 720p, 16:9를 확인하세요.')
                    require(all(p.get('model') == settings['model'] for p in body['plans']),
                            '한 번에 같은 모델의 영상만 제작할 수 있습니다.')
                    require(body.get('workflow') == 'delivery-2',
                            '제작실을 새로고침한 뒤 회차별 음성 참조를 다시 확인하세요.')
                    require(body.get('castPolicy') == CAST_POLICY,
                            '제작실을 새로고침하고 최신 캐릭터시트와 v3 음성을 확인하세요.')
                    require(body.get('propPolicy') == PROP_POLICY,
                            '제작실을 새로고침하고 소품별 1:1 생성 설정을 확인하세요.')
                    validate_staging(body)
                    require(body.get('directionPolicy') == DIRECTION_POLICY and all(
                            p.get('promptVersion') == body['plans'][0].get('promptVersion') and
                            p.get('promptVersion') in (1, 2) for p in body['plans']),
                            '공동 제작실과 실행기를 업데이트하고 같은 프롬프트 버전으로 준비하세요.')
                    validate_motion(body)
                    require(all(isinstance(p.get('speakers'), list) and isinstance(p.get('nativeSpeakers'), list)
                                and isinstance(p.get('speakerGroups'), dict) and p.get('model') for p in body['plans']),
                            '화자별 묶음 수와 모델을 확인하세요. 공개 제작실과 실행기를 업데이트하세요.')
                result = await run_in_threadpool(calls[action], body)
                if action == 'prepare' and getattr(runner, 'launch_budget', None):
                    print(f"견적 준비 완료 · {len(result['lines'])}묶음 · {result['total']}크레딧 · 추가 여유 {result.get('reserve',0)} · 승인 대기",flush=True)
        except (RuntimeError, ValueError, OSError) as exc:
            if action == 'prepare' and getattr(runner, 'launch_budget', None):
                print('견적 준비 오류', str(exc)[:220], flush=True)
            return JSONResponse(dict(error=str(exc)), status_code=400, headers=NO_STORE)
        except Exception as exc:
            return JSONResponse(dict(error=f'작업을 확인할 수 없습니다. {type(exc).__name__}'), status_code=400,
                                headers=NO_STORE)
        return JSONResponse(result, headers=NO_STORE)

    async def site(req):
        if req.headers.get('host') != host:
            return PlainTextResponse('Forbidden', 403)
        req.app.state.last_active = time.monotonic()
        rel = req.path_params['path'] or 'index.html'
        if ('\\' in rel or ':' in rel or any(x.startswith('.') for x in rel.split('/')) or
                not (rel in ('index.html', 'episodes.json') or re.fullmatch(r'studio-[a-z0-9-]+\.(js|css)', rel)
                     or rel.startswith('media/'))):
            return PlainTextResponse('Not found', 404)
        path = (WEB / rel).resolve()
        if not path.is_relative_to(WEB.resolve()) or not path.is_file():
            return PlainTextResponse('Not found', 404)
        headers = {'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff',
                   'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin'}
        if rel == 'index.html':
            headers['Content-Security-Policy'] = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
        if not rel.startswith('media/'):
            headers['Cache-Control'] = 'no-store'
        return FileResponse(path, headers=headers, media_type='text/javascript' if rel.endswith('.js') else None)

    return Starlette(routes=[Route('/api/{action}', api, methods=['GET', 'POST', 'OPTIONS']),
                             Route('/{path:path}', site, methods=['GET', 'HEAD'])])


def session(launch_budget=None):
    try:
        with requests.Session() as client:
            client.trust_env = False
            r = client.get(ORIGIN + '/api/session', timeout=1, allow_redirects=False)
            data = r.json()
            if data['app'] == 'studio-approval-1':
                require(data.get('voicePolicy') == VOICE_POLICY and data.get('staging') == STAGING
                        and data.get('castPolicy') == CAST_POLICY and data.get('propPolicy') == PROP_POLICY
                        and data.get('individualPolicy') == INDIVIDUAL_POLICY and data.get('videoPolicy') == VIDEO_POLICY
                        and data.get('preflightPolicy') == PREFLIGHT_POLICY and data.get('directionPolicy') == DIRECTION_POLICY
                        and data.get('productionLimits') == [30,45],
                        '이전 제작실 실행기가 열려 있습니다. 진행 중인 작업이 끝난 뒤 종료하고 새 실행기를 여세요.')
                require(not launch_budget or data.get('launchBudget') == launch_budget,
                        '열려 있는 제작실의 상한이 다릅니다. 진행 중인 작업이 끝나면 실행기를 다시 열어 주세요.')
                return data['token']
    except requests.ConnectionError:
        return None
    raise RuntimeError('제작실 포트를 다른 프로그램이 사용 중입니다.')


def open_studio():
    """One icon: start the server if needed, replace an idle outdated one, then open the page."""
    import subprocess
    def info():
        try:
            with requests.Session() as client:
                client.trust_env = False
                return client.get(ORIGIN + '/api/session', timeout=5, allow_redirects=False).json()
        except requests.ConnectionError:
            return None
    try:
        live = info()
        if live is not None:
            require(live.get('app') == 'studio-approval-1', '제작실 포트를 다른 프로그램이 사용 중입니다.')
            require(live.get('build'), '예전 제작실이 켜져 있습니다. 컴퓨터를 다시 시작한 뒤 열어 주세요.')
            if live['build'] != BUILD:
                with requests.Session() as client:
                    client.trust_env = False
                    reply = client.post(ORIGIN + '/api/quit', json={}, timeout=10,
                                        headers={'X-Studio-Token': live['token'], 'Origin': ORIGIN})
                # A busy server keeps working on its paid jobs. Use it as it is.
                if reply.ok:
                    for _ in range(60):
                        time.sleep(.5)
                        live = info()
                        if live is None:
                            break
        if live is None:
            subprocess.Popen([sys.executable, '-B', '-X', 'utf8', str(Path(__file__).resolve()), '--background'],
                             cwd=Path(__file__).resolve().parent, close_fds=True,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            for _ in range(80):
                time.sleep(.5)
                if info() is not None:
                    break
            else:
                raise RuntimeError('제작실을 켜지 못했습니다. 외장 E 드라이브 연결을 확인하고 다시 열어 주세요.')
        webbrowser.open(ORIGIN + '/')
    except (ValueError, RuntimeError, OSError) as exc:
        if sys.platform != 'win32':
            raise
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, str(exc)[:500], '국제교류처 제작실', 0x30)


def show(args, token):
    address = ORIGIN + '/'
    if args.script:
        from urllib.parse import quote
        with requests.Session() as client:
            client.trust_env = False
            resp = client.post(ORIGIN + '/api/draft', data=args.script.read_bytes(), timeout=15,
                               headers={'X-Studio-Token': token, 'X-Name': quote(args.script.name),
                                        'X-Episode': args.episode}, allow_redirects=False)
            info = resp.json()
        require('key' in info, info.get('error', '대본을 열지 못했습니다.'))
        address += ('?limit=45' if args.limit == 45 else '') + '#draft=' + info['key']
    elif args.episode:
        address += '?episode=' + args.episode + '&tab=previs&limit=' + str(args.limit)
    elif args.limit == 45:
        address += '?limit=45'
    if args.no_browser:
        print(address, flush=True)
    else:
        webbrowser.open(address)


def recover_on_start(runner, episode=None, seconds=None):
    """Called only after a successful bind. Retrieval has no submission capability."""
    try:
        runner.collect_existing()
    except (ValueError, RuntimeError, OSError) as exc:
        runner.update(message='영상 회수 대기', error=str(exc)[:300])
    return runner.restore_approved(episode, seconds)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--script', type=Path)
    parser.add_argument('--episode')
    parser.add_argument('--limit', type=int, choices=[30,45], default=30)
    parser.add_argument('--credit-cap', type=float, help='이 실행의 지정 회차·길이에 적용할 총 크레딧 상한')
    parser.add_argument('--no-browser', action='store_true')
    parser.add_argument('--background', action='store_true')
    parser.add_argument('--open', action='store_true', help='제작실을 켜고 웹 화면을 엽니다. 창을 띄워 둘 필요가 없습니다.')
    args = parser.parse_args()
    if args.open:
        return open_studio()
    if args.background:
        # pythonw has no console. Uvicorn's formatter needs a stream.
        import os
        if sys.stderr is None:
            sys.stderr = open(os.devnull, 'w', encoding='utf-8')
        if sys.stdout is None:
            sys.stdout = sys.stderr
    if args.script and not (args.episode and args.script.is_file() and args.script.suffix.lower() in FORMAT
                            and 0 < args.script.stat().st_size <= MAX_DRAFT):
        parser.error('대본 파일(.txt, .md, .hwp, .hwpx)과 --episode 3-1 형식의 회차가 필요합니다.')
    if args.episode and not re.fullmatch(r'[1-9][0-9]*-[1-9][0-9]*', args.episode):
        parser.error('회차 형식은 3-1처럼 입력하세요.')
    budget = None
    if args.credit_cap is not None:
        if not args.episode or not math.isfinite(args.credit_cap) or args.credit_cap <= 0 or args.script:
            parser.error('--credit-cap은 기존 회차와 양수 상한을 지정하세요.')
        budget = dict(episode=args.episode, seconds=args.limit, credits=args.credit_cap)
    token = session(budget)
    if token:
        if args.background:
            return
        show(args, token)
        return
    def when_ready():
        check_restore = not args.script
        for _ in range(100):
            time.sleep(.2)
            if not server.started:
                continue
            if not check_restore:
                runner.collect_existing()
            if check_restore:
                check_restore = False
                try:
                    if recover_on_start(runner, args.episode, args.limit if args.episode else None):
                        print('기존에 승인한 작업을 같은 크레딧 상한에서 이어받습니다.', flush=True)
                except Exception as exc:
                    reason = str(exc) if type(exc) is ValueError else '저장된 실행 기록과 저장 장치를 확인하세요.'
                    runner.update(message='자동 복구 보류', error=reason)
                    print('자동 복구 보류 · ' + reason, flush=True)
            if args.background:
                return
            token = session(budget)
            if token:
                show(args, token)
                return
        print('제작실 서버를 열지 못했습니다.')
    print('국제교류처 제작실 · 작업이 끝날 때까지 이 창을 열어 두세요. 종료는 Ctrl+C입니다.', flush=True)
    if sys.platform == 'darwin':
        from studio_mac import MacProduction
        runner = MacProduction()
    else:
        runner = Production()
    if budget:
        runner.launch_budget = budget
        runner.credit_caps[args.episode, args.limit] = args.credit_cap
        print(f'{args.episode}화 {args.limit}초 · 총 상한 {args.credit_cap}크레딧 · 직접 승인 후 시작', flush=True)
    app = make_app(runner)
    config = uvicorn.Config(app, host='127.0.0.1', port=PORT, access_log=False,
                            log_level='warning', loop='asyncio:SelectorEventLoop')
    server = app.state.server = uvicorn.Server(config)
    threading.Thread(target=when_ready, daemon=True).start()
    if args.no_browser:
        # A launch by Codex need not leave an unattended service running indefinitely.
        app.state.last_active = time.monotonic()
        def stop_when_idle():
            while not server.should_exit:
                time.sleep(60)
                if runner.state['busy']:
                    app.state.last_active = time.monotonic()
                elif time.monotonic() - app.state.last_active > 2 * 3600:
                    server.should_exit = True
        threading.Thread(target=stop_when_idle, daemon=True).start()
    try:
        server.run()
    except KeyboardInterrupt:
        print('제작실을 종료했습니다.')


if __name__ == '__main__':
    main()
