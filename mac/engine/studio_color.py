"""Conservative SDR matching of a continuation to the first reviewed group of a scene."""

from __future__ import annotations

from bisect import bisect_right
import json
import math
import os
from pathlib import Path
from statistics import median
import subprocess
import tempfile

import studio_media as media


_TAGS = ("color_range", "color_space", "color_transfer", "color_primaries")
_FFMPEG = ("ffmpeg", "-v", "error", "-xerror", "-threads", "2", "-filter_threads", "2")
_WIDTH, _HEIGHT, _HZ = 24, 14, 2
_SIZE = _WIDTH * _HEIGHT


def _inspect(path):
    """Keep a compact signature of presentation times and every audio packet."""
    info = json.loads(media._run(
        "ffprobe", "-v", "error", "-show_data_hash", "sha256", "-show_entries",
        "stream=index,codec_type,codec_name,width,height,pix_fmt,duration,time_base,nb_frames,"
        "sample_rate,channels,sample_aspect_ratio," + ",".join(_TAGS) +
        ":packet=stream_index,pts_time,duration_time,data_hash:format=duration",
        "-of", "json", *media._INPUT, path))
    streams = info["streams"]
    videos = [s for s in streams if s["codec_type"] == "video"]
    if len(videos) != 1 or any(s["codec_type"] not in ("audio", "video") for s in streams):
        raise ValueError("영상 한 트랙과 오디오만 있는 MP4가 필요합니다.")
    video = videos[0]
    duration = float(video["duration"])
    if not 0 < duration <= 120 or video["pix_fmt"] != "yuv420p":
        raise ValueError("120초 이내의 8비트 YUV 4:2:0 영상만 보정합니다.")
    if (video.get("color_range", "tv") != "tv" or video.get("color_space", "bt709") != "bt709"
            or video.get("color_primaries", "bt709") != "bt709"
            or video.get("color_transfer", "bt709") not in ("bt709", "iec61966-2-1")):
        raise ValueError("표준 SDR 제한 범위 색상 정보와 호환되지 않습니다.")
    frames, audio = [], []
    for p in info["packets"]:
        if p["stream_index"] == video["index"]:
            frames.append(p["pts_time"])
        else:
            audio.append((p["stream_index"], p["pts_time"], p.get("duration_time"), p["data_hash"]))
    if not frames or len(frames) != int(video.get("nb_frames", len(frames))):
        raise ValueError("영상 프레임 수가 일치하지 않습니다.")
    signature = (video["width"], video["height"], video.get("sample_aspect_ratio", "1:1"),
                 video["pix_fmt"], duration, info["format"]["duration"], sorted(frames),
                 [video.get(k) for k in _TAGS],
                 [s for s in streams if s["codec_type"] == "audio"], audio)
    return video, signature


def _samples(path):
    # Each sample is a grid of area averages in the source's own YUV domain.
    # Avoid RGB round trips, nearest-pixel aliasing and per-frame auto-exposure.
    filt = f"fps={_HZ},scale={_WIDTH}:{_HEIGHT}:flags=area:in_range=tv:out_range=tv"
    raw = subprocess.run(
        [*_FFMPEG, *media._INPUT, path, "-map", "0:v:0", "-vf", filt, "-pix_fmt", "yuv444p",
         "-f", "rawvideo", "-"], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, check=True, timeout=180,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    if not raw or len(raw) % (3 * _SIZE):
        raise ValueError("비교 가능한 영상 표본이 없습니다.")
    return [tuple(raw[i+j*_SIZE:i+(j+1)*_SIZE] for j in range(3))
            for i in range(0, len(raw), 3 * _SIZE)]


def _summary(frames):
    luma = sorted(y for ys, _, _ in frames for y in ys)
    chroma = [math.hypot(u - 128, v - 128) for _, us, vs in frames for u, v in zip(us, vs)]
    return {"samples": len(frames), "luma": round(sum(luma) / len(luma), 2),
            "p10": luma[len(luma)//10], "p90": luma[9*len(luma)//10],
            "chroma": round(median(chroma), 2)}


def _signature(frame):
    # Nearest viewpoint, independent of time, shot order, and small global shifts.
    ys, us, vs = frame
    ordered = sorted(ys)
    if ordered[9*_SIZE//10] - ordered[_SIZE//10] < 24:
        return None
    center = median(ys)
    return [x - center for x in ys[::7]] + list(us[::7]) + list(vs[::7])


def _difference(ref, src):
    """Return robust differences on matching tiles, excluding occlusions and lights."""
    dy = median(a-b for a, b in zip(ref[0], src[0]))
    if abs(dy) > 26:
        return None
    rows = [(a-b, u-128, v-128, x-128, z-128)
            for a, u, v, b, x, z in zip(*ref, *src)
            if 27 < a < 225 and 27 < b < 225 and abs(a-b-dy) <= 16
            and abs(u-x) <= 13 and abs(v-z) <= 13]
    if len(rows) < .48 * _SIZE:
        return None
    y = median(row[0] for row in rows)
    neutral = [(u-x, v-z) for _, u, v, x, z in rows
               if math.hypot(u, v) <= 14 and math.hypot(x, z) <= 14]
    du = dv = None
    if len(neutral) >= .08 * _SIZE:
        du, dv = (median(axis) for axis in zip(*neutral))
    gains = []
    for _, u, v, x, z in rows:
        x += du or 0
        z += dv or 0
        if min(math.hypot(u, v), math.hypot(x, z)) >= 13:
            gains.append(math.hypot(u, v) / math.hypot(x, z))
    gain = median(gains) if len(gains) >= .09 * _SIZE else None
    return y, du, dv, gain


def _pairs(reference, source, cuts):
    signatures = [(i, sig) for i, frame in enumerate(reference)
                  if (sig := _signature(frame)) is not None]
    if not signatures:
        return []
    pairs = []
    for j, frame in enumerate(source):
        t = (j + .5) / _HZ
        sig = _signature(frame)
        if sig is None or any(abs(t - cut) < .12 for cut in cuts):
            continue
        i, _ = min(signatures, key=lambda item: sum(abs(x-y) for x, y in zip(sig, item[1])))
        diff = _difference(reference[i], frame)
        if diff is not None:
            pairs.append((i, j, bisect_right(cuts, t), diff))
    return pairs


def _strong_change(reference, source):
    """A global correction is unsafe if a sustained, unrelated look is present."""
    def mean_color(frame):
        return tuple(sum(plane) / _SIZE for plane in frame)

    anchors = [mean_color(f) for f in reference]
    consecutive = 0
    for y, u, v in map(mean_color, source):
        if any(abs(y-a) <= 36 and math.hypot(u-b, v-c) <= 15 for a, b, c in anchors):
            consecutive = 0
        else:
            consecutive += 1
            if consecutive >= 3:
                return True
    return False


def _adjustment(pairs):
    # Require agreement within and across shots. One LUT for the whole group
    # keeps moving faces, walls and the area around cuts free of exposure ramps.
    def estimate(axis, deadband, maximum, limit, center=0):
        values = [(shot, diff[axis] - center) for _, _, shot, diff in pairs if diff[axis] is not None]
        if len(values) < max(2, .55 * len(pairs)):
            return 0
        mid = median(v for _, v in values)
        if not deadband <= abs(mid) <= maximum:
            return 0
        if sum(v * mid > 0 for _, v in values) < .75 * len(values):
            return 0
        for shot in {s for s, _ in values}:
            local = median(v for s, v in values if s == shot)
            if local * mid < 0 and abs(local) >= deadband:
                return 0
        return max(-limit, min(limit, mid * .7))

    return {"luma": round(estimate(0, 3, 26, 8)),
            "u": round(estimate(1, 2, 8, 2)), "v": round(estimate(2, 2, 8, 2)),
            "saturation": round(1 + estimate(3, .09, .40, .08, 1), 4)}


def _filter(adjustment):
    # Taper gently to identity at legal black/white and at chroma extremes.
    def lut(delta, lo, hi):
        weight = f"clip(min(val-{lo},{hi}-val)/44,0,1)"
        return f"'round(val+({delta})*{weight})'"

    y = lut(adjustment["luma"], 16, 235)
    u, v = (lut(f"(val-128)*({adjustment['saturation']}-1)+({adjustment[c]})", 16, 240)
            for c in ("u", "v"))
    return f"lutyuv=y={y}:u={u}:v={v}"


def _encode(src, dst, video, adjustment):
    names = {"color_space": "colorspace", "color_transfer": "color_trc"}
    tags = [arg for key in _TAGS if key in video for arg in ("-" + names.get(key, key), video[key])]
    media._run(*_FFMPEG, "-n", *media._INPUT, src, "-map", "0", "-map_metadata", "0",
               "-vf", _filter(adjustment), "-c:v", "libx264", "-crf", "15",
               "-preset", "fast", "-threads:v", "2", "-fps_mode", "passthrough",
               "-enc_time_base:v", video["time_base"], "-pix_fmt", video["pix_fmt"],
               *tags, "-c:a", "copy", "-movflags", "+faststart", dst)


def _improves(reference, output, pairs, adjustment):
    changes = [_difference(reference[i], output[j]) for i, j, _, _ in pairs]
    for k, key in enumerate(("luma", "u", "v", "saturation")):
        center = 1 if k == 3 else 0
        if adjustment[key] == center:
            continue
        errors = [(abs(pair[3][k] - center), abs(change[k] - center))
                  for pair, change in zip(pairs, changes)
                  if change and change[k] is not None and pair[3][k] is not None]
        if len(errors) < len(pairs) / 2 or median(a-b for a, b in errors) <= 0:
            return False
    return True


def match_video(reference: Path, source: Path, dest: Path,
                boundaries: list[float] | None = None) -> dict:
    """Publish only a validated new MP4. All other outcomes leave the inputs intact."""
    report = {"applied": False}
    try:
        reference, source, dest = map(Path, (reference, source, dest))
        if dest.exists() or dest.is_symlink():
            return dict(report, reason="기존 파일은 덮어쓰지 않습니다.")
        if dest.suffix.lower() != ".mp4" or not dest.parent.is_dir():
            return dict(report, reason="기존 폴더의 새 MP4 경로가 필요합니다.")
        if not reference.is_file() or not source.is_file():
            return dict(report, reason="로컬 기준 영상 또는 보정 대상이 없습니다.")
        if reference.samefile(source):
            return dict(report, reason="기준 영상 자체는 보정하지 않습니다.")
        ref, _ = _inspect(reference)
        video, original = _inspect(source)
        if any(ref.get(k) and video.get(k) and ref[k] != video[k] for k in _TAGS):
            return dict(report, reason="두 영상의 색상 규격이 다릅니다.")
        cuts = sorted({float(t) for t in boundaries or []})
        if not all(math.isfinite(t) and t >= 0 for t in cuts):
            return dict(report, reason="컷 경계가 유효하지 않습니다.")
        a, b = _samples(reference), _samples(source)
        pairs = _pairs(a, b, cuts)
        report.update(reference=_summary(a), source=_summary(b), matched=len(pairs))
        if len(pairs) < max(2, .35 * len(b)):
            return dict(report, reason="같은 구도에서 비교할 수 있는 표본이 부족합니다.")
        if _strong_change(a, b):
            return dict(report, reason="조명이나 색이 크게 달라지는 구간이 있어 원본을 유지합니다.")
        adjustment = _adjustment(pairs)
        report["adjustment"] = adjustment
        if adjustment == {"luma": 0, "u": 0, "v": 0, "saturation": 1}:
            return dict(report, reason="안정적인 색 차이가 없어 원본을 유지합니다.")
        with tempfile.TemporaryDirectory(prefix=".studio-color-", dir=dest.parent) as tmp:
            candidate = Path(tmp) / "matched.mp4"
            _encode(source, candidate, video, adjustment)
            _, rendered = _inspect(candidate)
            if original != rendered:
                return dict(report, reason="보정본의 프레임·시간·음성·색상 규격 검증에 실패했습니다.")
            result = _samples(candidate)
            report["after"] = _summary(result)
            if len(b) != len(result) or not _improves(a, result, pairs, adjustment):
                return dict(report, reason="보정 후 기준 영상과의 색 차이가 충분히 줄지 않았습니다.")
            media._publish(candidate, dest)
        return dict(report, applied=True, path=str(dest), reason="기준 영상과 대조해 고정 색보정을 적용했습니다.")
    except (ValueError, RuntimeError) as exc:
        return dict(report, reason=str(exc)[:300])
    except (OSError, subprocess.SubprocessError, KeyError, IndexError, TypeError, OverflowError) as exc:
        return dict(report, reason=f"로컬 영상 보정 실패 ({type(exc).__name__})")
