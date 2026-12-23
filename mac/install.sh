#!/bin/bash
# 공개 저장소에서 Mac 제작실을 받아 ~/Studio-macOS에 설치한다. 다시 실행하면 새 버전으로 바꾼다.
# 로그인, 프로그램 설치, 힉스필드 호출은 하지 않는다. 제작 기록은 ~/Library/Application Support에 따로 있다.
set -eu
fail() { printf '\n%s\n' "$1" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || fail '이 설치 파일은 macOS용입니다.'
target="$HOME/Studio-macOS"
[ ! -L "$target" ] || fail "$target 이 다른 폴더를 가리킵니다. 확인한 뒤 다시 실행하세요."
if [ -e "$target" ] && [ ! -f "$target/engine/studio_server.py" ]; then
    fail "$target 에 제작실이 아닌 자료가 있습니다. 옮긴 뒤 다시 실행하세요."
fi

work="$(mktemp -d "$HOME/.studio-install.XXXXXX")"
trap 'rm -rf "$work"' EXIT
printf '%s\n' '제작실을 내려받습니다. 약 1GB입니다.'
curl -fL --retry 3 -o "$work/source.tgz" \
    https://codeload.github.com/seoultechsigmak/korean-drama-ep01-studio/tar.gz/refs/heads/main ||
    fail '내려받지 못했습니다. 인터넷 연결을 확인하고 다시 실행하세요.'
mkdir "$work/source" "$work/new" "$work/new/web"
tar -xzf "$work/source.tgz" -C "$work/source" --strip-components 1 ||
    fail '압축을 풀지 못했습니다. 저장 공간을 확인하고 다시 실행하세요.'
rm "$work/source.tgz"

src="$work/source"
mv "$src/mac/engine" "$work/new/engine"
mv "$src/mac/launch.command" "$work/new/제작실_시작.command"
mv "$src/mac/usage.txt" "$work/new/사용법.txt"
mv "$src/media" "$src/index.html" "$src/episodes.json" "$src"/studio-*.js "$src"/studio-*.css "$work/new/web/"
chmod 755 "$work/new/제작실_시작.command"
[ -f "$work/new/engine/studio_server.py" ] || fail '받은 파일이 완전하지 않습니다. 다시 실행하세요.'

if [ -e "$target" ]; then
    old="$target-이전-$(date +%Y%m%d-%H%M%S)"
    mv "$target" "$old"
    printf '%s\n' "이전 버전은 $old 에 남겨 두었습니다."
fi
mv "$work/new" "$target"
printf '%s\n' "설치했습니다. $target/제작실_시작.command 를 여세요."
