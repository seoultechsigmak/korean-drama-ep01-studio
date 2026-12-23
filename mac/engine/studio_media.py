"""Save one approved Higgsfield result and split its planned shots on frame boundaries."""

from contextlib import suppress
import ctypes
import errno
from functools import lru_cache
import hashlib
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, build_opener


def output_paths(output_dir, group_id, shots):
    """Compute the exact target names for preflight, without creating any files."""
    # A missing version is only used when finishing a pre-existing 45s job.
    if not re.fullmatch(r"E[1-9]\d*-[1-9]\d*-S\d{2,4}(?:-(?:30|45|V2-45)s)?-G\d{2,4}", group_id, re.ASCII):
        raise ValueError(f"그룹 번호 형식 오류: {group_id!r}")
    if not shots:
        raise ValueError("분할할 샷이 없습니다.")
    episode, scene_and_group = group_id.split("-S")
    prefix = episode + "_S" + scene_and_group.replace("-", "_")
    folder = Path(output_dir).resolve()
    clips = []
    previous_num = 0
    previous_end = None
    for shot in shots:
        num, start, end = shot["num"], shot["start"], shot["end"]
        if type(num) is not int or num <= previous_num:
            raise ValueError("샷 번호는 순서대로 증가하는 양수여야 합니다.")
        if not (math.isfinite(start) and math.isfinite(end) and 0 <= start < end):
            raise ValueError(f"SH{num:02d} 시작·종료 시각을 확인하세요.")
        if previous_end is not None and abs(start - previous_end) > 0.02:
            raise ValueError(f"SH{num:02d} 앞에 샷 간격 또는 겹침이 있습니다.")
        previous_num, previous_end = num, end
        clips.append(folder / f"{prefix}_SH{num:02d}.mp4")
    return folder / f"{prefix}_원본.mp4", clips


def _check_url(url):
    parts = urlsplit(url)
    host = parts.hostname or ""
    if (parts.scheme != "https" or parts.username is not None or
            parts.port not in (443, None) or
            not (host == "higgsfield.ai" or host.endswith((".higgsfield.ai", ".cloudfront.net")))):
        raise ValueError("승인된 힉스필드 결과 HTTPS 주소가 아닙니다.")


class _Redirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _download(url, target):
    _check_url(url)
    limit = 2 * 1024**3
    try:
        with build_opener(_Redirect()).open(url, timeout=90) as response, target.open("xb") as out:
            length = int(response.headers.get("Content-Length", 0))
            if response.status != 200 or not 0 <= length <= limit:
                raise ValueError("영상 응답 상태 또는 크기를 확인하세요.")
            while data := response.read(1024 * 1024):
                if out.tell() + len(data) > limit:
                    raise ValueError("원본 다운로드 크기가 2GB를 초과했습니다.")
                out.write(data)
            if not out.tell() or (length and out.tell() != length):
                raise ValueError("원본 영상 다운로드가 불완전합니다.")
    except OSError as exc:
        # Signed URL query parameters must stay out of job logs.
        raise RuntimeError(f"다운로드 실패 ({getattr(exc, 'code', type(exc).__name__)})") from None


def _sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


_MACOS = sys.platform == "darwin"
_UNSUPPORTED = {errno.ENOSYS, errno.ENOTSUP, errno.EOPNOTSUPP, errno.EINVAL, errno.EPERM}


def _rename_exclusive(source, target):
    """Darwin renamex_np with RENAME_EXCL, defined in <sys/stdio.h>."""
    rename = ctypes.CDLL(None, use_errno=True).renamex_np
    rename.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint]
    rename.restype = ctypes.c_int
    if rename(os.fsencode(source), os.fsencode(target), 0x00000004) != 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code), str(target))


def _publish(source, target):
    """Commit only to a fresh name, including volumes without hard links."""
    try:
        os.link(source, target)
        return
    except OSError as exc:
        if not _MACOS or exc.errno not in _UNSUPPORTED:
            raise
    try:
        _rename_exclusive(source, target)
        return
    except OSError as exc:
        if exc.errno not in _UNSUPPORTED:
            raise
    # Some removable volumes lack both primitives. Reserve a new name exclusively
    # and discard only our own incomplete copy on a recoverable write failure.
    with source.open("rb") as src:
        identity = None
        try:
            with target.open("xb") as out:
                identity = os.fstat(out.fileno())
                shutil.copyfileobj(src, out, length=1024 * 1024)
                out.flush()
                os.fsync(out.fileno())
        except BaseException:
            with suppress(FileNotFoundError):
                if identity and os.path.samestat(identity, target.lstat()):
                    target.unlink()
            raise


def _run(*args):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            stdin=subprocess.DEVNULL, text=True, encoding="utf-8",
                            errors="replace", timeout=600,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode:
        raise RuntimeError(f"{args[0]} 실패: {result.stderr[-500:].strip()}")
    return result.stdout


@lru_cache(maxsize=1)
def check_ffmpeg():
    """Probe the Mac toolchain before a paid request. Never writes a media file."""
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise FileNotFoundError("ffmpeg와 ffprobe가 모두 필요합니다.")
    _run("ffprobe", "-version")
    encoders = _run("ffmpeg", "-hide_banner", "-encoders")
    if not all(re.search(r"^\s*\S+\s+" + name + r"\s", encoders, re.M) for name in ("libx264", "aac")):
        raise RuntimeError("libx264와 AAC 인코더가 포함된 FFmpeg가 필요합니다.")
    if "-fps_mode" not in _run("ffmpeg", "-hide_banner", "-h", "full"):
        raise RuntimeError("FFmpeg를 -fps_mode 옵션을 지원하는 버전으로 업데이트하세요.")


_INPUT = ["-protocol_whitelist", "file", "-f", "mov", "-i"]


def _probe(path):
    raw = _run("ffprobe", "-v", "error", "-show_entries",
               "stream=codec_type,duration,nb_frames,color_range,color_space,color_primaries,color_transfer:format=duration:format_tags=comment",
               "-of", "json", *_INPUT, path)
    info = json.loads(raw)
    video = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    if not video:
        raise ValueError("원본에서 영상 트랙을 찾지 못했습니다.")
    duration = float(video.get("duration", info["format"].get("duration", 0)))
    if not 0 < duration <= 120:
        raise ValueError("영상 길이를 확인하세요. 그룹당 최대 120초입니다.")
    return {
        "duration": duration,
        "audio": any(s["codec_type"] == "audio" for s in info["streams"]),
        "frames": int(video.get("nb_frames", 0)),
        "color": {k: video[k] for k in ("color_range", "color_space", "color_primaries", "color_transfer")
                  if video.get(k) and video[k] not in ("unknown", "unspecified", "reserved")},
        "comment": info["format"].get("tags", {}).get("comment"),
    }


def _frames(path, meta):
    # Keep the complete source frame index, even when the file is variable-rate.
    raw = _run("ffmpeg", "-v", "error", "-xerror", *_INPUT, path,
               "-map", "0:v:0", "-vf", "scale=300:-2,format=rgb24,select='gte(scene,0)',"
               "metadata=mode=print:key=lavfi.scene_score:file=-", "-an", "-f", "null", "-")
    frames = [(float(t), float(score)) for t, score in re.findall(
        r"pts_time:([\d.eE+-]+)\s+lavfi\.scene_score=([\d.eE+-]+)", raw)]
    if not frames or (meta["frames"] and len(frames) != meta["frames"]):
        raise ValueError("전체 프레임을 읽지 못했습니다. 원본을 확인하세요.")
    frames.append((frames[0][0] + meta["duration"], 0))
    if any(first[0] >= second[0] for first, second in zip(frames, frames[1:])):
        raise ValueError("영상 프레임 순서 또는 재생 시간을 확인하세요.")
    return frames


def _cuts(frames, shots, warnings):
    def nearest(t):
        return min(range(len(frames)), key=lambda i: abs(frames[i][0] - t))

    cuts = [nearest(shots[0]["start"])]
    transitions = [i for i in range(1, len(frames) - 1) if frames[i][1] >= 0.20]
    for left, right in zip(shots, shots[1:]):
        t = right["start"]
        window = min(0.7, 0.4 * (t - left["start"]), 0.4 * (right["end"] - t))
        candidates = [i for i in transitions if abs(frames[i][0] - t) <= window]
        label = f"SH{right['num']:02d} 시작 ({t:g}초)"
        if candidates:
            best = max(candidates, key=lambda i: frames[i][1] / (1 + abs(frames[i][0] - t)))
            if len(candidates) > 1 or frames[best][1] < 0.30:
                warnings.append(f"{label} 전환이 모호합니다. {frames[best][0]:g}초 컷 검수 필요.")
            cuts.append(best)
        else:
            warnings.append(f"{label} 전환 미검출. 계획 시점에 분할했으니 검수하세요.")
            cuts.append(nearest(t))
    last = shots[-1]["end"]
    if last > frames[-1][0] + 0.04:
        warnings.append(f"계획 끝({last:g}초)보다 원본({frames[-1][0]:g}초)이 짧습니다.")
    cuts.append(nearest(last))
    if any(a >= b for a, b in zip(cuts, cuts[1:])):
        raise ValueError("최소 한 프레임을 확보할 수 없는 샷이 있습니다. 원본과 샷 시각을 확인하세요.")
    for i in transitions:
        if cuts[0] < i < cuts[-1] and i not in cuts and frames[i][1] >= 0.35:
            warnings.append(f"{frames[i][0]:g}초에 계획 외 전환이 감지됐습니다. 검수 필요.")
    return cuts


def _encode(original, target, first, stop, start, end, audio, tag, *, color=None):
    # Explicitly carry known stream tags across metadata stripping; do not guess absent tags.
    names = {"color_space": "colorspace", "color_transfer": "color_trc"}
    flags = [arg for k,v in (color or {}).items() for arg in ("-" + names.get(k,k), v)]
    sound = ["-map", "0:a:0", "-af", f"atrim=start={start:.6f}:end={end:.6f},asetpts=PTS-STARTPTS",
             "-c:a", "aac", "-b:a", "192k"] if audio else ["-an"]
    _run("ffmpeg", "-v", "error", "-xerror", "-n", *_INPUT, original, "-map", "0:v:0",
         "-vf", f"trim=start_frame={first}:end_frame={stop},setpts=PTS-STARTPTS",
         "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p",
         "-fps_mode", "passthrough", *flags, *sound, "-map_metadata", "-1", "-metadata",
         f"comment={tag}", "-movflags", "+faststart", target)


def _validate_clip(path, tag, length, audio):
    meta = _probe(path)
    if meta["frames"] != length or meta["comment"] != tag or meta["audio"] != audio:
        raise FileExistsError(f"샷의 원본·구간·오디오가 다릅니다. 덮어쓰기 중단: {path}")


def inspect_boundaries(path, shots):
    warnings = []
    frames = _frames(path, _probe(path))
    cuts = _cuts(frames, shots, warnings)
    return dict(_cut_warnings=warnings, _boundaries=[frames[i][0] for i in cuts],
                _frame_times=[t for t, score in frames[:-1]])


def process_video(source, output_dir, group_id, shots, *, progress=None):
    """Return absolute output paths and QA notes. Local inputs must be explicit Path objects."""
    report = progress or (lambda _: None)
    original, clips = output_paths(output_dir, group_id, shots)
    folder = original.parent
    if os.name == "nt" and folder.drive.upper() != "E:":
        raise FileNotFoundError("외장 E 드라이브의 기존 영상 폴더를 확인하세요.")
    if not folder.is_dir():
        raise FileNotFoundError("영상 저장 폴더와 드라이브 연결을 확인하세요.")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise FileNotFoundError("ffmpeg와 ffprobe가 모두 필요합니다.")
    if any(p.is_symlink() for p in (original, *clips)):
        raise FileExistsError("대상에 심볼릭 링크가 있습니다. 안전을 위해 중단합니다.")
    warnings = []
    # Keep every scratch file on the selected output volume.
    with tempfile.TemporaryDirectory(dir=folder, prefix=".studio-") as tmp:
        scratch = Path(tmp)
        staged = scratch / "original.mp4"
        if isinstance(source, Path):
            if source.resolve() == original:
                staged = original
            else:
                shutil.copyfile(source, staged)
        else:
            report(f"{group_id} 원본 다운로드")
            _download(source, staged)
        digest = _sha(staged)
        reuse_original = original.exists()
        if reuse_original and staged != original and _sha(original) != digest:
            raise FileExistsError(f"같은 이름의 다른 원본이 있습니다: {original}")
        report(f"{group_id} 전환 지점 분석")
        meta = _probe(staged)
        frames = _frames(staged, meta)
        if not reuse_original:
            _publish(staged, original)
        if not meta["audio"]:
            warnings.append("원본에 오디오 트랙이 없습니다.")
        cuts = _cuts(frames, shots, warnings)
        pending = []
        for clip, first, stop in zip(clips, cuts, cuts[1:]):
            tag = f"studio:{digest}:{first}:{stop}"
            if clip.exists():
                _validate_clip(clip, tag, stop - first, meta["audio"])
            else:
                pending.append((clip, first, stop, tag))
        for clip, first, stop, tag in pending:
            report(f"{clip.name} 분할")
            temp_clip = scratch / clip.name
            _encode(original, temp_clip, first, stop, frames[first][0], frames[stop][0], meta["audio"], tag, color=meta["color"])
            _validate_clip(temp_clip, tag, stop - first, meta["audio"])
            _publish(temp_clip, clip)
    return {
        "original": str(original), "clips": [str(path) for path in clips], "warnings": warnings,
        "sha256": digest, "duration": meta["duration"], "audio": meta["audio"],
        "boundaries": [frames[i][0] for i in cuts],
    }
