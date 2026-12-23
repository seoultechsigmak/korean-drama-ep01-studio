# 국제교류처 제작실 Mac 설치 안내 (Codex용)

사용자가 이 문서를 보고 Mac에 제작실을 설치해 달라고 했을 때 따르는 순서입니다.

## 지킬 것

- 이미지, 영상, 음성을 생성하지 않습니다. 힉스필드 크레딧을 쓰지 않습니다. 제작 버튼도 누르지 않습니다.
- 로그인, 권한 허용, 프로젝트와 저장 폴더 선택은 사용자가 직접 합니다. 비밀번호나 인증 파일을 묻거나 복사하지 않습니다.
- 프로그램을 새로 설치하기 전에 무엇을 설치하는지 사용자에게 알리고 확인을 받습니다.
- 제작실 코드는 수정하지 않습니다. 오류가 나면 오류 문구를 그대로 사용자에게 전합니다.

## 순서

1. 저장 공간을 확인합니다. 설치 중에는 약 3GB가 필요하고, 설치 후에는 약 1GB와 영상 저장 공간이 필요합니다.
2. 필요한 프로그램을 확인합니다.

   ```bash
   python3 --version
   ffmpeg -version | head -1
   ffprobe -version | head -1
   codex --version
   codex login status
   ```

   Python은 3.11 이상이어야 합니다. Homebrew가 있으면 `brew install python ffmpeg`로 설치할 수 있습니다. `codex` 명령이 없으면 Codex CLI를 OpenAI 공식 안내에 따라 설치합니다. 로그인되어 있지 않으면 사용자에게 로그인을 부탁합니다.
3. 제작실을 받습니다. 실행하기 전에 스크립트 내용을 읽어 봅니다.

   ```bash
   curl -fsSL -o /tmp/studio-install.sh https://seoultechsigmak.github.io/korean-drama-ep01-studio/mac/install.sh
   cat /tmp/studio-install.sh
   bash /tmp/studio-install.sh
   ```

   `~/Studio-macOS`에 설치됩니다. 이미 있으면 이전 폴더를 이름을 바꿔 남기고 새 버전을 넣습니다. 제작 기록은 다른 곳에 있어 그대로 유지됩니다. 새 버전으로 바꿀 때는 진행 중인 제작이 없는지 먼저 확인하고 제작실 실행 창을 닫습니다.
4. Codex에 Higgsfield 플러그인이 연결됐는지 확인합니다. 제작실은 이 연결로 힉스필드를 호출합니다. 연결되지 않았으면 사용자에게 Codex의 플러그인 화면에서 Higgsfield를 연결해 달라고 합니다.
5. 제작실을 엽니다.

   ```bash
   open ~/Studio-macOS/제작실_시작.command
   ```

   처음에는 전용 Python 환경을 준비합니다. 터미널 창이 제작 서버이므로 제작하는 동안 닫지 않습니다. 브라우저에 제작실 화면이 열리면 됩니다.
6. 사용자에게 다음을 알립니다.
   - 도구 메뉴의 ‘저장 설정’에서 힉스필드 프로젝트와 저장 폴더를 직접 고릅니다. 프로젝트가 보이지 않으면 프로젝트 소유자에게 권한을 요청합니다.
   - 다음부터는 `~/Studio-macOS/제작실_시작.command`만 열면 됩니다.
   - 제작 기록은 컴퓨터마다 따로 저장됩니다. 다른 사람이 만든 씬을 다시 만들면 비용이 한 번 더 듭니다. 담당할 씬을 먼저 정합니다.
