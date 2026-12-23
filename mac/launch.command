#!/bin/bash
# macOS Terminal / Bash 3.2. Keep the caller's directory for relative --script paths.
set -eu
umask 077
trap 'printf "\n제작실 시작을 취소했습니다.\n" >&2; exit 130' INT

fail() {
    printf '\n%s\n' "$1" >&2
    if [ -t 0 ]; then
        read -r -p 'Enter를 누르면 종료합니다. ' _ || true
    fi
    exit 1
}

[ "$(uname -s)" = Darwin ] || fail '이 실행 파일은 macOS용입니다.'
[ -n "${HOME:-}" ] && [ -d "$HOME" ] || fail '현재 사용자의 홈 폴더를 확인하세요.'
unset PYTHONHOME PYTHONPATH CDPATH
root="$(cd -P -- "$(/usr/bin/dirname "$0")" && pwd -P)" || fail '제작실 경로를 열 수 없습니다.'
engine="$root/engine"
for file in engine/studio_{server,production,mac,pipeline,mcp,media,quality,delivery,recovery}.py \
            engine/requirements.txt web/index.html web/studio-production.js web/studio-variants.js; do
    [ -r "$root/$file" ] ||
        fail '제작실 구성 파일이 누락됐습니다. 새 ZIP 전체를 압축 해제한 뒤 제작실_시작.command를 여세요.'
done

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:/Library/Frameworks/Python.framework/Versions/Current/bin:$PATH:/Applications/Codex.app/Contents/Resources:$HOME/Applications/Codex.app/Contents/Resources"
python=''
for name in python3 python3.14 python3.13 python3.12 python3.11; do
    candidate="$(type -P "$name")" || continue
    if [ "$candidate" = /usr/bin/python3 ] && ! /usr/bin/xcode-select -p >/dev/null 2>&1; then
        continue
    fi
    if version="$("$candidate" -I -B -c 'import sys, ensurepip, venv
if sys.version_info < (3, 11): raise SystemExit(1)
print("%d.%d" % sys.version_info[:2])' 2>/dev/null)"; then
        python="$candidate"
        break
    fi
done
[ -n "$python" ] || fail 'Python 3.11 이상과 venv, pip가 필요합니다. python.org의 macOS 설치 패키지로 설치한 뒤 다시 여세요.'

if ! type -P codex >/dev/null; then
    printf '%s\n' '영상 생성과 GPT 검수에는 Codex CLI가 필요합니다. ChatGPT 계정으로 로그인하고 Higgsfield를 연결하세요. 프리비즈는 지금 열 수 있습니다.'
fi
if ! type -P ffmpeg >/dev/null || ! type -P ffprobe >/dev/null; then
    printf '%s\n' '영상 검수와 컷 분리에 FFmpeg와 ffprobe가 필요합니다. Homebrew를 쓰면 brew install ffmpeg로 설치하고 다시 여세요. 프리비즈는 지금 열 수 있습니다.'
fi
if [ -n "${STUDIO_WHISPER_MODEL:-}" ] && { ! type -P whisper-cli >/dev/null || [ ! -r "$STUDIO_WHISPER_MODEL" ]; }; then
    printf '%s\n' '한국어 대사 전사를 켜려면 whisper-cli와 STUDIO_WHISPER_MODEL의 모델 경로를 확인하세요.'
fi

support="$HOME/Library/Application Support/InternationalStudio"
envdir="$support/venv-$version-$(uname -m)"
printf '%s\n' '국제교류처 제작실을 준비합니다. 준비 중 취소하려면 Ctrl+C를 누르세요.'
if ! "$python" -I -B -X utf8 - "$envdir" "$engine/requirements.txt" <<'PY'
import fcntl
import hashlib
import os
from pathlib import Path
import subprocess
import sys

envdir, requirements = map(Path, sys.argv[1:])
for folder in (envdir.parent, envdir):
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if folder.is_symlink() or folder.stat().st_uid != os.getuid():
        sys.exit('제작실 환경의 소유자와 폴더 경로를 확인하세요.')
    folder.chmod(0o700)

# Two quick launches must not install into the same environment concurrently.
with (envdir / '.setup.lock').open('a') as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    py = envdir / 'bin' / 'python'
    stamp = envdir / '.requirements.sha256'
    digest = hashlib.sha256(requirements.read_bytes()).hexdigest()
    command = [str(py), '-I', '-B', '-X', 'utf8']
    def ready():
        return py.is_file() and subprocess.run(command + [
            '-c', 'import requests, starlette, uvicorn, sys; assert sys.prefix != sys.base_prefix'
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0

    if not stamp.is_file() or stamp.read_text().strip() != digest or not ready():
        print('제작실 전용 Python 환경에 필요한 패키지를 설치합니다.', flush=True)
        if not py.is_file():
            subprocess.run([sys.executable, '-I', '-B', '-m', 'venv', str(envdir)], check=True)
        subprocess.run(command + [
            '-m', 'pip', '--isolated', '--require-virtualenv', '--disable-pip-version-check',
            '--no-input', '--no-cache-dir', 'install', '-r', str(requirements)
        ], env=dict(os.environ, PIP_CONFIG_FILE=os.devnull), check=True)
        if not ready():
            sys.exit('제작실 전용 환경의 패키지를 확인할 수 없습니다.')
        stamp.write_text(digest + '\n')
PY
then
    fail '제작실 전용 환경을 준비하지 못했습니다. 인터넷 연결과 홈 폴더 쓰기 권한, Python 설치를 확인하세요.'
fi

exec "$envdir/bin/python" -B -X utf8 "$engine/studio_server.py" "$@"
