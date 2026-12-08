import re
from typing import List, Dict, Any, Optional


def format_timestamp(seconds: Optional[float]) -> Optional[str]:
    if seconds is None or seconds < 0:
        return None
    total = int(round(seconds))
    hours = total // 3600
    mins = (total % 3600) // 60
    secs = total % 60
    if hours > 0:
        return f"{hours:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def parse_timestamp_to_seconds(ts: str) -> Optional[float]:
    if not ts:
        return None
    cleaned = ts.strip().replace(",", ".")
    parts = cleaned.split(":")
    try:
        if len(parts) == 3:
            h, m, s = float(parts[0]), float(parts[1]), float(parts[2])
            return round(h * 3600 + m * 60 + s, 2)
        if len(parts) == 2:
            m, s = float(parts[0]), float(parts[1])
            return round(m * 60 + s, 2)
    except ValueError:
        return None
    return None


def _extract_speaker_and_text(body: str) -> tuple[Optional[str], str]:
    m = re.match(r"^([A-Z][A-Za-z0-9 ._-]{1,36}):\s+(.+)$", body.strip())
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return None, body.strip()


def parse_transcript(raw_text: str) -> Dict[str, Any]:
    """Parse timestamped (SRT/VTT/[MM:SS]) or untimed plain text transcripts honestly.

    Never invents timestamps for untimed text: untimed segments carry start_sec=None,
    end_sec=None, timestamp=None, and has_timestamps=False.
    """
    text = (raw_text or "").strip()
    if not text:
        return {"has_timestamps": False, "duration_sec": None, "segments": []}

    lines = text.splitlines()

    # 1. Detect SRT / WebVTT cue blocks: 00:01:02,000 --> 00:01:05,500
    cue_pattern = re.compile(
        r"(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})"
    )
    if any(cue_pattern.search(line) for line in lines):
        segments: List[Dict[str, Any]] = []
        i = 0
        while i < len(lines):
            line = lines[i].strip()
            m = cue_pattern.search(line)
            if m:
                start_sec = parse_timestamp_to_seconds(m.group(1))
                end_sec = parse_timestamp_to_seconds(m.group(2))
                i += 1
                cue_text_lines = []
                while i < len(lines) and lines[i].strip() and not cue_pattern.search(lines[i]):
                    if not lines[i].strip().isdigit():
                        cue_text_lines.append(re.sub(r"<[^>]+>", "", lines[i].strip()))
                    i += 1
                joined = " ".join(cue_text_lines).strip()
                if joined:
                    speaker, spoken = _extract_speaker_and_text(joined)
                    segments.append({
                        "index": len(segments),
                        "speaker": speaker,
                        "text": spoken,
                        "start_sec": start_sec,
                        "end_sec": end_sec,
                        "timestamp": format_timestamp(start_sec),
                        "timestamp_end": format_timestamp(end_sec),
                    })
            else:
                i += 1
        if segments:
            last_end = max((s["end_sec"] or s["start_sec"] or 0) for s in segments)
            return {
                "has_timestamps": True,
                "duration_sec": round(last_end, 2) if last_end > 0 else None,
                "segments": segments,
            }

    # 2. Detect inline timestamps like [00:01:24], (01:24), or 01:24 -
    inline_ts = re.compile(
        r"^\s*(?:\[(\d{1,2}:\d{2}(?::\d{2})?)\]|\((\d{1,2}:\d{2}(?::\d{2})?)\)|(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–|]?)\s*(.+)$"
    )
    timed_rows: List[Dict[str, Any]] = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        m = inline_ts.match(stripped)
        if m:
            ts_str = m.group(1) or m.group(2) or m.group(3)
            body = m.group(4)
            sec = parse_timestamp_to_seconds(ts_str)
            if sec is not None:
                speaker, spoken = _extract_speaker_and_text(body)
                timed_rows.append({
                    "index": len(timed_rows),
                    "speaker": speaker,
                    "text": spoken,
                    "start_sec": sec,
                    "end_sec": None,
                    "timestamp": format_timestamp(sec),
                    "timestamp_end": None,
                })
        elif timed_rows:
            # Continuation line for previous timed segment
            timed_rows[-1]["text"] = (timed_rows[-1]["text"] + " " + stripped).strip()

    if len(timed_rows) >= 2:
        # Fill end_sec from next segment's start_sec (leaving final segment end estimated only by word reading pace or null)
        for idx in range(len(timed_rows) - 1):
            next_start = timed_rows[idx + 1]["start_sec"]
            timed_rows[idx]["end_sec"] = next_start
            timed_rows[idx]["timestamp_end"] = format_timestamp(next_start)
        last = timed_rows[-1]
        # Estimate final cue tail only as +max(6, words/2.5) if we need an upper timeline bound
        tail_est = round((last["start_sec"] or 0) + max(8.0, len(last["text"].split()) / 2.5), 2)
        last["end_sec"] = tail_est
        last["timestamp_end"] = format_timestamp(tail_est)
        return {
            "has_timestamps": True,
            "duration_sec": tail_est,
            "segments": timed_rows,
        }

    # 3. Untimed plain transcript -> preserve ordered passages with null timestamps
    passages: List[Dict[str, Any]] = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        speaker, spoken = _extract_speaker_and_text(stripped)
        passages.append({
            "index": len(passages),
            "speaker": speaker,
            "text": spoken,
            "start_sec": None,
            "end_sec": None,
            "timestamp": None,
            "timestamp_end": None,
        })

    return {
        "has_timestamps": False,
        "duration_sec": None,
        "segments": passages,
    }


def segments_from_youtube_snippets(snippets: list) -> Dict[str, Any]:
    """Convert YouTubeTranscriptApi snippets into normalized timestamped segments."""
    segments: List[Dict[str, Any]] = []
    for idx, s in enumerate(snippets):
        start = float(getattr(s, "start", 0.0) if not isinstance(s, dict) else s.get("start", 0.0))
        dur = float(getattr(s, "duration", 3.0) if not isinstance(s, dict) else s.get("duration", 3.0))
        txt = (getattr(s, "text", "") if not isinstance(s, dict) else s.get("text", "")).replace("\n", " ").strip()
        if not txt:
            continue
        end = round(start + max(dur, 0.5), 2)
        segments.append({
            "index": len(segments),
            "speaker": None,
            "text": txt,
            "start_sec": round(start, 2),
            "end_sec": end,
            "timestamp": format_timestamp(start),
            "timestamp_end": format_timestamp(end),
        })
    duration_sec = max((s["end_sec"] or 0.0) for s in segments) if segments else None
    return {
        "has_timestamps": bool(segments),
        "duration_sec": duration_sec,
        "segments": segments,
    }


def _format_srt_time(seconds: float) -> str:
    ms = int(round((seconds - int(seconds)) * 1000))
    total = int(seconds)
    h = total // 3600
    m = (total % 3600) // 60
    s = total % 60
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_srt_from_segments(segments: List[Dict[str, Any]], start_sec: Optional[float] = None, end_sec: Optional[float] = None) -> Optional[str]:
    """Generate valid SRT subtitle content ONLY from genuine timestamped segments.

    Returns None when segments lack real timing information.
    """
    timed = [s for s in segments if s.get("start_sec") is not None]
    if not timed:
        return None

    filtered = []
    for s in timed:
        st = float(s["start_sec"])
        en = float(s.get("end_sec") or (st + 4.0))
        if start_sec is not None and en < start_sec:
            continue
        if end_sec is not None and st > end_sec:
            continue
        offset = float(start_sec or 0.0)
        rel_start = max(0.0, st - offset)
        rel_end = max(rel_start + 0.5, en - offset)
        filtered.append((rel_start, rel_end, s.get("text", "")))

    if not filtered:
        return None

    blocks = []
    for idx, (st, en, txt) in enumerate(filtered, start=1):
        blocks.append(f"{idx}\n{_format_srt_time(st)} --> {_format_srt_time(en)}\n{txt}")
    return "\n\n".join(blocks)
