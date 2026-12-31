"""Normalize source captions and keep clip selection and export on the same cue set."""
import html
import math
import re
import unicodedata
from typing import Any

MAX_TRANSCRIPT_CHARS = 500_000
MAX_CUES = 10_000
CLOCK = r"\d{1,6}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?"
CUE = re.compile(rf"^({CLOCK})\s+-->\s+({CLOCK})(?:\s+.*)?$")
INLINE = re.compile(rf"^(?:\[({CLOCK})\]|\(({CLOCK})\)|({CLOCK})(?:\s*[-–|])?)(?:\s+|(?<=[\])]))(.+)$")


class TranscriptError(ValueError):
    """An input or selection that cannot be represented by the source."""


def format_timestamp(seconds: float | None) -> str | None:
    if seconds is None:
        return None
    total_ms = round(seconds * 1000)
    total, ms = divmod(total_ms, 1000)
    hours, remainder = divmod(total, 3600)
    minutes, seconds = divmod(remainder, 60)
    prefix = f"{hours:02d}:" if hours else ""
    fraction = f".{ms:03d}" if ms else ""
    return f"{prefix}{minutes:02d}:{seconds:02d}{fraction}"


def parse_timestamp_to_seconds(stamp: str) -> float:
    parts = stamp.replace(",", ".").split(":")
    seconds = float(parts[-1])
    minutes = int(parts[-2])
    if seconds >= 60 or (len(parts) == 3 and minutes >= 60):
        raise TranscriptError("Invalid source timecode.")
    hours = int(parts[0]) if len(parts) == 3 else 0
    return round(hours * 3600 + minutes * 60 + seconds, 3)


def _cue(index, body, start=None, end=None, timing="untimed"):
    label, separator, speech = body.partition(": ")
    valid_speaker = (
        separator and speech.strip() and 0 < len(label) <= 37 and label[0].isalpha()
        and all(char.isalnum() or unicodedata.category(char).startswith("M") or char in " .’'_-"
                for char in label)
    )
    speaker, text = (label.strip(), speech.strip()) if valid_speaker else (None, body)
    return {
        "index": index, "cue_id": f"cue-{index + 1}", "speaker": speaker, "text": text,
        "start_sec": start, "end_sec": end, "timestamp": format_timestamp(start),
        "timestamp_end": format_timestamp(end), "timing": timing,
    }


def parse_transcript(raw_text: str) -> dict[str, Any]:
    raw_text = (raw_text or "").lstrip("\ufeff").strip()
    if len(raw_text) > MAX_TRANSCRIPT_CHARS or "\x00" in raw_text:
        raise TranscriptError("Use a text transcript of at most 500,000 characters.")
    lines = [line.strip() for line in raw_text.splitlines()]
    vtt = bool(lines and re.match(r"^WEBVTT(?:\s|$)", lines[0]))
    blocks = re.split(r"\n\s*\n", "\n".join(lines))
    segments = []
    if vtt or any("-->" in line and re.match(r"^\d+:", line) for line in lines):
        for block in blocks:
            rows = block.splitlines()
            if not rows or vtt and re.match(r"^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)", rows[0]):
                continue
            position = 0 if "-->" in rows[0] else 1
            match = CUE.fullmatch(rows[position]) if position < len(rows) else None
            if not match or position + 1 >= len(rows):
                raise TranscriptError("Each SRT or VTT cue needs valid start and end timecodes and text.")
            start, end = map(parse_timestamp_to_seconds, match.groups())
            body = " ".join(rows[position + 1:])
            voice = re.match(r"^<v(?:\.[^ >]+)*\s+([^>]+)>", body) if vtt else None
            body = html.unescape(re.sub(r"</?(?:b|i|u|c|v|lang|ruby|rt|font|br)(?:[ .][^>]*)?>", "", body)).strip()
            if voice:
                body = f"{voice[1]}: {body}"
            if not body or "-->" in body or end <= start:
                raise TranscriptError("Caption cues need speech and an end later than the start.")
            segments.append(_cue(len(segments), body, start, end, "explicit"))
        if not segments:
            raise TranscriptError("No caption cues were found.")
        segments.sort(key=lambda cue: cue["start_sec"])
        for index, cue in enumerate(segments):
            cue.update(index=index, cue_id=f"cue-{index + 1}")
    else:
        for line in filter(None, lines):
            match = INLINE.match(line)
            if match:
                stamp = next(value for value in match.groups()[:3] if value is not None)
                start = parse_timestamp_to_seconds(stamp)
                if segments and segments[-1]["start_sec"] is not None:
                    previous = segments[-1]
                    if start <= previous["start_sec"]:
                        raise TranscriptError("Inline transcript starts must be strictly increasing.")
                    previous.update(end_sec=start, timestamp_end=format_timestamp(start), timing="inferred_end")
                segments.append(_cue(len(segments), match[4], start, timing="start_only"))
            elif segments and segments[-1]["start_sec"] is not None:
                segments[-1]["text"] += " " + line
            else:
                segments.append(_cue(len(segments), line))
    if len(segments) > MAX_CUES:
        raise TranscriptError("Use a transcript with at most 10,000 cues.")
    return {
        "segments": segments,
        "has_timestamps": any(cue["start_sec"] is not None for cue in segments),
        "duration_sec": max(cue["end_sec"] for cue in segments) if segments and
        all(cue["timing"] == "explicit" for cue in segments) else None,
    }


def segments_from_youtube_snippets(snippets: list) -> dict[str, Any]:
    segments = []
    for snippet in snippets:
        get = snippet.get if isinstance(snippet, dict) else lambda field, default: getattr(snippet, field, default)
        start = round(float(get("start", -1)), 3)
        end = round(start + float(get("duration", 0)), 3)
        body = " ".join(get("text", "").split())
        if body and 0 <= start < end and math.isfinite(end):
            segments.append(_cue(len(segments), body, start, end, "explicit"))
    if len(segments) > MAX_CUES:
        raise TranscriptError("This caption track is too long. Import a shorter caption file.")
    return {
        "segments": segments, "has_timestamps": bool(segments),
        "duration_sec": max((cue["end_sec"] for cue in segments), default=None),
    }


def _srt_time(seconds: float) -> str:
    total, ms = divmod(round(seconds * 1000), 1000)
    hours, remainder = divmod(total, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"


def cue_text(cue: dict) -> str:
    return f"{cue['speaker']}: {cue['text']}" if cue.get("speaker") else cue["text"]


def select_range(segments: list[dict], start: float, end: float) -> list[dict]:
    if not (math.isfinite(start) and math.isfinite(end) and 0 <= start < end):
        raise TranscriptError("Set nonnegative cut bounds with the end after the start.")
    if start != round(start, 3) or end != round(end, 3):
        raise TranscriptError("Cut bounds support millisecond precision.")
    timed = [cue for cue in segments if cue["end_sec"] is not None]
    if not timed or start < min(cue["start_sec"] for cue in timed) or end > max(cue["end_sec"] for cue in timed):
        raise TranscriptError("Cut bounds must fall within the available caption ranges.")
    matched = [cue for cue in timed if cue["start_sec"] < end and start < cue["end_sec"]]
    if not matched:
        raise TranscriptError("This cut is in a gap with no transcript cues.")
    return matched


def build_srt_from_segments(segments: list[dict], start_sec: float | None = None,
                            end_sec: float | None = None) -> str | None:
    if not segments or any(cue["timing"] != "explicit" for cue in segments):
        return None
    start = 0 if start_sec is None else start_sec
    end = end_sec if end_sec is not None else max(cue["end_sec"] for cue in segments)
    rows = []
    for cue in segments:
        left = max(start, cue["start_sec"]) - start
        right = min(end, cue["end_sec"]) - start
        if right > left:
            rows.append(f"{len(rows) + 1}\n{_srt_time(left)} --> {_srt_time(right)}\n{cue_text(cue)}")
    return "\n\n".join(rows) + "\n" if rows else None
