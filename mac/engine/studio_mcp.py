"""제작실 전용 Higgsfield MCP. 현재 Codex의 연결을 임시 세션에서 재사용한다.

호출자는 승인된 작업만 전달한다. 모델 턴, 로그인, 재시도, 추가 승인 처리는 하지 않는다.
"""

import json
import queue
import shutil
import subprocess
import threading
import time
from pathlib import Path


_TOOLS = frozenset({
    "list_workspaces", "list_projects", "get_project", "list_folders", "get_folder",
    "create_folder", "models_get", "estimate_video_cost", "media_upload", "media_confirm",
    "estimate_image_cost", "estimate_audio_cost", "generate_image", "generate_audio", "list_voices",
    "attach_project_assets", "get_project_asset_details", "get_project_asset_prompt",
    "list_project_assets", "resolve_project_assets", "update_project_assets",
    "generate_video", "jobs_wait", "show_generation_by_ids",
})
_RECONNECT = "Codex 플러그인에서 Higgsfield 연결을 확인하고 다시 연결해 주세요."


class HiggsfieldError(RuntimeError):
    """화면에 표시할 수 있는 오류. 원문에는 임시 URL이나 사용자 자료가 포함될 수 있다."""


def _failure(operation, error):
    message = str(error).lower()
    if any(hint in message for hint in (
        "reauth", "unauthorized", "unauthenticated", "authentication required",
        "not authenticated", "oauth", "token expired", "not connected", "401",
    )):
        return HiggsfieldError(_RECONNECT)
    if any(hint in message for hint in ("method not found", "unknown method", "-32601")):
        return HiggsfieldError("Codex CLI가 MCP 직접 호출을 지원하지 않습니다. Codex를 업데이트해 주세요.")
    if any(hint in message for hint in ("tool not found", "unknown tool", "unknown mcp server")):
        return HiggsfieldError(f"{operation} 도구가 없습니다. {_RECONNECT}")
    if "insufficient" in message and "credit" in message:
        return HiggsfieldError("Higgsfield 크레딧이 부족합니다.")
    if "invalid" in message or "validation" in message:
        return HiggsfieldError(f"Higgsfield {operation} 입력값을 확인해 주세요.")
    return HiggsfieldError(f"Higgsfield {operation} 호출에 실패했습니다. 작업 상태를 확인해 주세요.")


def _read_messages(stream, inbox):
    try:
        for line in stream:
            message = json.loads(line)
            # 응답과 승인 요청만 처리한다. 세션 알림은 저장하지 않는다.
            if "id" in message:
                inbox.put(message)
    except (OSError, ValueError):
        pass
    finally:
        inbox.put(None)


class Higgsfield:
    """한 작업에서 순차 호출하는 동기식 클라이언트. with Higgsfield() as hf: 로 사용."""

    def __init__(self, timeout=120):
        self.timeout = timeout
        self._process = None
        self._serial = 0
        self._video_quotes = set()

    def __enter__(self):
        if self._process is not None:
            raise HiggsfieldError("Higgsfield 연결이 이미 열려 있습니다.")
        executable = shutil.which("codex.exe") or shutil.which("codex")
        if not executable:
            raise HiggsfieldError("PATH에서 Codex CLI를 찾을 수 없습니다.")
        self._inbox = queue.Queue()
        try:
            self._process = subprocess.Popen(
                [executable, "app-server", "--listen", "stdio://"],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except OSError:
            raise HiggsfieldError("Codex CLI를 시작하지 못했습니다.") from None
        try:
            threading.Thread(
                target=_read_messages, args=(self._process.stdout, self._inbox), daemon=True,
            ).start()
            self._request("initialize", {
                "clientInfo": {"name": "studio", "title": "제작실", "version": "1.0"},
                "capabilities": {"experimentalApi": True},
            })
            self._send({"method": "initialized"})
            started = self._request("thread/start", {
                "cwd": str(Path(__file__).resolve().parent),
                "sandbox": "read-only", "ephemeral": True,
            })
            self._thread_id = started["thread"]["id"]
            return self
        except BaseException:
            self.close()
            raise

    def __exit__(self, *exc):
        self.close()

    def close(self):
        self._video_quotes.clear()
        process, self._process = self._process, None
        if process is None:
            return
        try:
            process.stdin.close()
        except OSError:
            pass
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        process.stdout.close()

    def _send(self, message):
        try:
            self._process.stdin.write((json.dumps(message, allow_nan=False) + "\n").encode("utf-8"))
            self._process.stdin.flush()
        except OSError:
            raise HiggsfieldError("Codex 연결이 끊겼습니다. 제출된 작업을 확인해 주세요.") from None

    def _request(self, method, params):
        self._serial += 1
        self._send({"method": method, "id": self._serial, "params": params})
        operation = params.get("tool", method)
        deadline = time.monotonic() + self.timeout
        while True:
            try:
                reply = self._inbox.get(timeout=max(0, deadline - time.monotonic()))
            except queue.Empty:
                self.close()
                raise HiggsfieldError(f"{operation} 응답 시간이 초과됐습니다. 제출된 작업을 확인해 주세요.") from None
            if reply is None:
                raise HiggsfieldError("Codex 연결이 종료됐습니다. 제출된 작업을 확인해 주세요.")
            if "method" in reply:
                # Codex 자체 승인이나 재인증을 대신 수락하지 않는다.
                self.close()
                raise HiggsfieldError(f"Codex에서 추가 확인을 요청해 중단했습니다. {_RECONNECT}")
            if reply["id"] != self._serial:
                continue
            if "error" in reply:
                raise _failure(operation, reply["error"])
            return reply["result"]

    def call(self, tool: str, arguments: dict) -> dict:
        if self._process is None:
            raise HiggsfieldError("Higgsfield 연결이 열려 있지 않습니다.")
        if tool not in _TOOLS:
            raise HiggsfieldError("제작실에서 지원하지 않는 MCP 도구입니다.")
        if tool in ("estimate_video_cost", "generate_video"):
            params = arguments.get("params")
            # A bare quote is opaque. Accept it once, from this session's generation quotes only.
            if isinstance(params, dict) and "ref" in params:
                ref = params["ref"]
                if (tool != "generate_video" or set(params) != {"ref"}
                        or not isinstance(ref, str) or ref not in self._video_quotes):
                    raise HiggsfieldError("이 연결에서 확인한 원본 영상 생성 견적만 사용할 수 있습니다.")
                self._video_quotes.remove(ref)
            elif not isinstance(params, dict) or params.get("mode") != "generate":
                raise HiggsfieldError("유료 영상 수정은 금지되어 있습니다.")
        result = self._request("mcpServer/tool/call", {
            "threadId": self._thread_id, "server": "codex_apps",
            "tool": "higgsfield." + tool, "arguments": arguments,
        })
        data = result.get("structuredContent")
        if result.get("isError") or not isinstance(data, dict) or data.get("error"):
            raise _failure(tool, data.get("error") if isinstance(data, dict) and data.get("error") else result.get("content"))
        if tool == "estimate_video_cost":
            ref = data.get("quote_ref")
            changes = data.get("adjustments") or {}
            if not isinstance(changes, dict) or "mode" in changes:
                raise HiggsfieldError("영상 생성 모드 변경을 허용하지 않습니다.")
            if isinstance(ref, str) and ref:
                self._video_quotes.add(ref)
        return data
