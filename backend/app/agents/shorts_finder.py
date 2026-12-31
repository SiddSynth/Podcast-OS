import json
import re
import urllib.request
from typing import Dict, Any, List, Optional
from urllib.parse import parse_qs, urlsplit
from backend.app.agents.base import BaseAgent
from backend.app.agents.sample_episodes import SAMPLE_EPISODE_1
from backend.app.agents.transcript_parser import (
    parse_transcript,
    segments_from_youtube_snippets,
    format_timestamp,
    build_srt_from_segments, cue_text, select_range, TranscriptError,
)


def extract_video_id(url_or_text: str) -> Optional[str]:
    try:
        parsed = urlsplit(url_or_text)
        host = parsed.hostname
    except ValueError:
        return None
    if parsed.scheme not in {"https", "http"} or parsed.username or parsed.password:
        return None
    path = parsed.path.strip("/").split("/")
    if host == "youtu.be" and len(path) == 1:
        candidate = path[0]
    elif host in {"youtube.com", "www.youtube.com", "m.youtube.com"}:
        if path == ["watch"]:
            candidate = parse_qs(parsed.query).get("v", [""])[0]
        elif len(path) == 2 and path[0] in {"embed", "shorts", "live"}:
            candidate = path[1]
        else:
            return None
    else:
        return None
    return candidate if re.fullmatch(r"[0-9A-Za-z_-]{11}", candidate) else None


def extract_time_offset(url_or_text: str) -> Optional[int]:
    if not url_or_text:
        return None
    m = re.search(r"[?&]t=([0-9]+)s?", url_or_text)
    return int(m.group(1)) if m else None


def get_youtube_metadata(video_id: str) -> tuple[str, str]:
    try:
        url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
        req = urllib.request.Request(url, headers={"User-Agent": "PodcastOS/2.1"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data.get("title", ""), data.get("author_name", "")
    except Exception:
        return "", ""


def fetch_youtube_snippets(video_id: str) -> tuple[list, Optional[str]]:
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
        api = YouTubeTranscriptApi()
        fetched = api.fetch(video_id, languages=["en", "en-US", "en-GB", "en-IN", "hi"])
        snippets = getattr(fetched, "snippets", None) or list(fetched)
        if snippets:
            return snippets, None
        return [], "No caption tracks were returned for this video."
    except Exception:
        return [], "YouTube captions are unavailable. Import a TXT, SRT or VTT file."


def evaluate_editorial_heuristics(text: str, has_timestamps: bool, duration_sec: Optional[float]) -> Dict[str, Any]:
    """Deterministic, documented editorial heuristic assessment.

    Evaluates structural signals rather than predicting views or audience retention.
    """
    low = (text or "").lower()
    words = text.split()
    word_count = len(words)
    first_sentence = re.split(r"[.!?\n]+", text.strip())[0] if text.strip() else ""

    strong_opening = (
        8 <= len(first_sentence.split()) <= 28
        and (
            any(k in first_sentence.lower() for k in ["never", "most", "why", "every", "beat", "stop", "actually", "problem", "secret", "truth", "instead", "?"])
            or len(first_sentence) >= 45
        )
    )
    standalone_clarity = 35 <= word_count <= 185 and not re.match(r"^(and |but |so |then |also |it |that )", low.strip())
    emotional_intensity = any(
        k in low
        for k in ["quit", "fail", "regret", "mask", "trap", "courage", "survive", "trick", "wait", "actually", "never", "beat", "worry", "panic"]
    )
    novelty = bool(re.search(r"\b\d+%|\$\d+|ninety|four-hundred|eighteen|ten times|first\b|contrary|instead", low))
    discussion_potential = any(
        k in low for k in ["instead", "versus", "vs", "rather than", "better than", "don't", "beats", "myth", "political", "habit"]
    )
    context_required = word_count < 30 or bool(re.match(r"^(this|that|they|those|it)\b", low.strip()))

    tags: List[str] = []
    score = 45
    criteria: List[Dict[str, Any]] = []

    checks = [
        ("Strong opening", strong_opening, 15, "First sentence is concise and frames a direct tension or claim."),
        ("Standalone clarity", standalone_clarity, 15, "Passage length (35–185 words) works without prior setup."),
        ("Emotional intensity", emotional_intensity, 10, "Contains candid, high-conviction, or self-correcting phrasing."),
        ("Novelty", novelty, 10, "Includes concrete contrast, specific figures, or counter-intuitive framing."),
        ("Discussion potential", discussion_potential, 10, "Presents a debatable trade-off or clear point of view."),
    ]
    for label, met, weight, reason in checks:
        if met:
            tags.append(label)
            score += weight
        criteria.append({"label": label, "met": met, "weight": weight, "reason": reason})

    if context_required:
        tags.append("Context required")
        score = max(30, score - 10)
        criteria.append({
            "label": "Context required",
            "met": True,
            "weight": -10,
            "reason": "Starts with a pronoun or short fragment; consider adding brief host setup.",
        })

    return {
        "heuristic_score": min(98, max(25, score)),
        "editorial_tags": tags,
        "criteria_breakdown": criteria,
        "scoring_note": (
            "Heuristic editorial score (0–100) derived from opening length, standalone word count, specificity, "
            "and contrast markers. It is not a prediction of views or audience retention."
        ),
        "timing_verified": has_timestamps,
        "duration_sec": round(duration_sec, 1) if duration_sec is not None else None,
    }


class ShortsFinderAgent(BaseAgent):
    def run(
        self,
        transcript_text: Optional[str] = None,
        youtube_url: Optional[str] = None,
        episode_title: Optional[str] = None,
        use_demo: bool = False,
    ) -> Dict[str, Any]:
        if use_demo:
            parsed = parse_transcript(SAMPLE_EPISODE_1["raw_transcript"])
            clips = self._extract_deterministic_clips(
                segments=parsed["segments"],
                full_transcript=SAMPLE_EPISODE_1["raw_transcript"],
                has_timestamps=parsed["has_timestamps"],
                title=SAMPLE_EPISODE_1["title"],
                speaker_fallback="Maya Nair",
            )
            return {
                "execution_mode": "demo",
                "is_sample": True,
                "transcript_available": True,
                "has_timestamps": parsed["has_timestamps"],
                "duration_sec": parsed["duration_sec"],
                "episode_title": SAMPLE_EPISODE_1["title"],
                "youtube_video_id": None,
                "youtube_url": None,
                "segments": parsed["segments"],
                "clips": clips,
                "notice": "Curated fictional demo episode (Ep. 014 — Maya Nair). All timestamps and excerpts match the sample transcript verbatim.",
            }

        url_candidate = youtube_url
        if url_candidate and not extract_video_id(url_candidate):
            raise TranscriptError("Enter a supported YouTube video link or import a local transcript.")
        detected_vid = extract_video_id(url_candidate) if url_candidate else None
        time_offset = extract_time_offset(url_candidate) if url_candidate else None

        # 1. YouTube mode: require real transcript/captions (never fabricate clips from title!)
        if detected_vid:
            yt_title, yt_channel = get_youtube_metadata(detected_vid)
            snippets, yt_err = fetch_youtube_snippets(detected_vid)
            if not snippets:
                return {
                    "execution_mode": "unavailable",
                    "is_sample": False,
                    "transcript_available": False,
                    "has_timestamps": False,
                    "duration_sec": None,
                    "episode_title": yt_title or episode_title or f"YouTube Video ({detected_vid})",
                    "channel_name": yt_channel or None,
                    "youtube_video_id": detected_vid,
                    "youtube_url": f"https://www.youtube.com/watch?v={detected_vid}",
                    "segments": [],
                    "clips": [],
                    "error": yt_err or "Transcript captions are not available for this YouTube video.",
                    "notice": (
                        "Cannot identify spoken moments from video title or channel name alone. "
                        "Paste or import a transcript to analyze actual dialogue, or run metadata topic brainstorming separately."
                    ),
                }

            parsed = segments_from_youtube_snippets(snippets)
            full_text = "\n".join(
                f"[{s['timestamp']}] {s['text']}" if s.get("timestamp") else s["text"]
                for s in parsed["segments"]
            )
            return self._analyze_parsed_transcript(
                parsed=parsed,
                full_transcript=full_text,
                title=yt_title or episode_title or f"YouTube ({detected_vid})",
                speaker_fallback=yt_channel or "Speaker",
                youtube_video_id=detected_vid,
                youtube_url=f"https://www.youtube.com/watch?v={detected_vid}",
                time_offset=time_offset,
            )

        # 2. Pasted / uploaded transcript text
        if not transcript_text or not transcript_text.strip():
            return {
                "execution_mode": "unavailable",
                "is_sample": False,
                "transcript_available": False,
                "has_timestamps": False,
                "duration_sec": None,
                "episode_title": episode_title or "Untitled Transcript",
                "segments": [],
                "clips": [],
                "error": "No transcript text or supported YouTube URL was provided.",
                "clips_count": 0,
            }

        parsed = parse_transcript(transcript_text)
        return self._analyze_parsed_transcript(
            parsed=parsed,
            full_transcript=transcript_text,
            title=episode_title or "Transcript Session",
            speaker_fallback="Speaker",
        )

    def _analyze_parsed_transcript(
        self,
        parsed: Dict[str, Any],
        full_transcript: str,
        title: str,
        speaker_fallback: str,
        youtube_video_id: Optional[str] = None,
        youtube_url: Optional[str] = None,
        time_offset: Optional[int] = None,
    ) -> Dict[str, Any]:
        segments = parsed.get("segments", [])
        has_timestamps = bool(parsed.get("has_timestamps"))


        clips = self._extract_deterministic_clips(
            segments=segments,
            full_transcript=full_transcript,
            has_timestamps=has_timestamps,
            title=title,
            speaker_fallback=speaker_fallback,
            time_offset=time_offset,
        )
        return {
            "execution_mode": "deterministic",
            "is_sample": False,
            "transcript_available": True,
            "has_timestamps": has_timestamps,
            "duration_sec": parsed.get("duration_sec"),
            "episode_title": title,
            "youtube_video_id": youtube_video_id,
            "youtube_url": youtube_url,
            "segments": segments,
            "clips": clips,
            "notice": "Local deterministic passage selection & heuristic editorial assessment.",
        }

    def _extract_deterministic_clips(
        self,
        segments: List[Dict[str, Any]],
        full_transcript: str,
        has_timestamps: bool,
        title: str,
        speaker_fallback: str,
        time_offset: Optional[int] = None,
    ) -> List[Dict[str, Any]]:
        if not segments:
            return []

        # Group short consecutive cues (e.g. YouTube 3-5s snippets) into ~45-70 word passages
        windows: List[Dict[str, Any]] = []
        if has_timestamps and len(segments) > 6 and all(len(s["text"].split()) < 22 for s in segments[:6]):
            i = 0
            while i < len(segments):
                bucket = [segments[i]]
                words = len(segments[i]["text"].split())
                j = i + 1
                while j < len(segments) and words < 75:
                    bucket.append(segments[j])
                    words += len(segments[j]["text"].split())
                    j += 1
                windows.append({
                    "s_idx": i,
                    "e_idx": j - 1,
                    "bucket": bucket,
                })
                i = max(i + 2, j - 1)
        else:
            # Larger turn-based segments (like [MM:SS] Host / Guest or untimed paragraphs)
            for idx, seg in enumerate(segments):
                # Pair short Host prompt + Guest answer when short
                if (seg.get("speaker") or "").lower() == "host" and len(seg["text"].split()) < 35 and idx + 1 < len(segments):
                    bucket = [seg, segments[idx + 1]]
                    windows.append({"s_idx": idx, "e_idx": idx + 1, "bucket": bucket})
                elif (seg.get("speaker") or "").lower() != "host" or len(seg["text"].split()) >= 25:
                    windows.append({"s_idx": idx, "e_idx": idx, "bucket": [seg]})

        if not windows:
            windows = [{"s_idx": 0, "e_idx": len(segments) - 1, "bucket": segments}]

        scored_windows = []
        for w in windows:
            bucket = w["bucket"]
            raw_excerpt = " ".join(
                (f"{s['speaker']}: {s['text']}" if s.get("speaker") else s["text"]) for s in bucket
            ).strip()
            if len(raw_excerpt.split()) < 12 and len(windows) > 1:
                continue

            start_sec = bucket[0].get("start_sec") if has_timestamps else None
            end_sec = max((cue["end_sec"] for cue in bucket), default=None) if all(
                cue["end_sec"] is not None for cue in bucket
            ) else None
            dur_sec = round(end_sec - start_sec, 3) if (has_timestamps and start_sec is not None and end_sec is not None) else None

            heuristics = evaluate_editorial_heuristics(raw_excerpt, has_timestamps, dur_sec)
            boost = 10 if (time_offset is not None and start_sec is not None and abs(start_sec - time_offset) < 45) else 0
            scored_windows.append({
                "sort_score": heuristics["heuristic_score"] + boost,
                "heuristics": heuristics,
                "s_idx": w["s_idx"],
                "e_idx": w["e_idx"],
                "bucket": bucket,
                "raw_excerpt": raw_excerpt,
                "start_sec": start_sec,
                "end_sec": end_sec,
                "dur_sec": dur_sec,
            })

        if not scored_windows:
            bucket = segments[: min(3, len(segments))]
            raw_excerpt = " ".join(map(cue_text, bucket))
            start_sec = bucket[0].get("start_sec") if has_timestamps else None
            end_sec = max((cue["end_sec"] for cue in bucket), default=None) if all(
                cue["end_sec"] is not None for cue in bucket
            ) else None
            dur_sec = round(end_sec - start_sec, 3) if (has_timestamps and start_sec is not None and end_sec is not None) else None
            heuristics = evaluate_editorial_heuristics(raw_excerpt, has_timestamps, dur_sec)
            scored_windows.append({
                "sort_score": heuristics["heuristic_score"],
                "heuristics": heuristics,
                "s_idx": 0,
                "e_idx": len(bucket) - 1,
                "bucket": bucket,
                "raw_excerpt": raw_excerpt,
                "start_sec": start_sec,
                "end_sec": end_sec,
                "dur_sec": dur_sec,
            })

        scored_windows.sort(key=lambda x: x["sort_score"], reverse=True)

        # Pick up to 4 non-overlapping passages
        selected: List[Dict[str, Any]] = []
        for cand in scored_windows:
            overlaps = any(
                not (cand["e_idx"] < sel["s_idx"] or cand["s_idx"] > sel["e_idx"])
                for sel in selected
            )
            if not overlaps:
                selected.append(cand)
            if len(selected) == 4:
                break

        clips: List[Dict[str, Any]] = []
        for idx, item in enumerate(selected):
            bucket = item["bucket"]
            main_seg = next((s for s in bucket if (s.get("speaker") or "").lower() != "host"), bucket[0])
            spoken_sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", main_seg["text"]) if len(s.strip()) > 10]
            lead_sentence = spoken_sentences[0] if spoken_sentences else main_seg["text"][:140]

            cleaned_lead = re.sub(r"[^A-Za-z0-9 ]", "", lead_sentence.replace("-", " "))
            words_for_title = [w for w in cleaned_lead.split() if len(w) > 2][:6]
            short_topic = " ".join(words_for_title).capitalize() if words_for_title else f"Passage {idx + 1}"

            start_sec = item["start_sec"]
            end_sec = item["end_sec"]
            dur_sec = item["dur_sec"]
            if start_sec is not None and end_sec is not None:
                bucket = select_range(segments, start_sec, end_sec)
            excerpt = " ".join(map(cue_text, bucket))
            srt_preview = build_srt_from_segments(bucket, start_sec, end_sec)
            speaker_name = main_seg.get("speaker") or speaker_fallback
            tags = item["heuristics"]["editorial_tags"]

            clips.append({
                "id": f"clip-{idx + 1}",
                "title": f"{short_topic}" if len(short_topic) > 12 else f"Highlight {idx + 1}: {short_topic}",
                "start_segment_idx": bucket[0]["index"],
                "end_segment_idx": bucket[-1]["index"],
                "cue_ids": [cue["cue_id"] for cue in bucket],
                "start_sec": start_sec,
                "end_sec": end_sec,
                "timestamp_start": format_timestamp(start_sec) if has_timestamps else None,
                "timestamp_end": format_timestamp(end_sec) if has_timestamps else None,
                "duration": f"{dur_sec:g}s" if dur_sec is not None else None,
                "duration_sec": dur_sec,
                "speaker": speaker_name,
                "original_excerpt": excerpt,
                "verified_in_transcript": True,
                "suggested_hook": lead_sentence,
                "hook_assessment": (
                    "Strong opening phrase found directly at the start of this turn."
                    if "Strong opening" in tags
                    else "Opens mid-thought; consider a 2-second title card for viewer context."
                ),
                "context": f"Turn #{item['s_idx'] + 1} from {title}" + (f" ({format_timestamp(start_sec)})" if has_timestamps and start_sec is not None else " (untimed passage)"),
                "reason": "Matched heuristic criteria: " + (", ".join(tags) if tags else "Coherent self-contained passage"),
                "alternative_titles": [
                    f"{speaker_name}: {short_topic}",
                    f"Why {short_topic.lower()} matters",
                ],
                "thumbnail_text": " ".join(words_for_title[:3]).upper() or "CUTTING ROOM",
                "editing_notes": (
                    f"Trim cleanly before '{lead_sentence[:45]}...'. Remove filler breaths and hold 0.5s after the closing sentence."
                ),
                "b_roll_suggestions": f"Display a clean lower-third for {speaker_name} and visual context matching '{short_topic}'.",
                "caption_draft": f"From {title}: {lead_sentence}",
                "social_copy": {
                    "linkedin": f"Takeaway from {title} ({speaker_name}):\n\n\"{lead_sentence}\"\n\nWhat trade-offs have you seen here?",
                    "x_post": f"\"{lead_sentence[:210]}\" — {speaker_name}",
                    "short_caption": f"{lead_sentence[:140]} (Clip from {title})",
                },
                "srt_content": srt_preview,
                "editorial_assessment": evaluate_editorial_heuristics(excerpt, bool(srt_preview), dur_sec),
            })

        return clips

    def recalculate_clip(
        self,
        transcript_text: str,
        start_sec: Optional[float] = None,
        end_sec: Optional[float] = None,
        custom_excerpt: Optional[str] = None,
        clip_title: Optional[str] = None,
    ) -> Dict[str, Any]:
        parsed = parse_transcript(transcript_text)
        segments = parsed["segments"]
        has_timestamps = parsed["has_timestamps"]

        if not segments:
            raise TranscriptError("Add a source transcript before selecting a clip.")
        if start_sec is not None or end_sec is not None:
            if start_sec is None or end_sec is None:
                raise TranscriptError("Provide both start and end bounds.")
            matched = select_range(segments, start_sec, end_sec)
            excerpt = " ".join(map(cue_text, matched))
            dur_sec = round(end_sec - start_sec, 3)
            srt_content = build_srt_from_segments(matched, start_sec, end_sec)
        else:
            matched = segments
            excerpt = " ".join(map(cue_text, matched))
            if custom_excerpt is not None and " ".join(custom_excerpt.split()) != excerpt:
                raise TranscriptError("Select source text from the transcript.")
            dur_sec = None
            srt_content = None

        heuristics = evaluate_editorial_heuristics(excerpt, bool(srt_content), dur_sec)
        return {
            "title": clip_title or "Adjusted Clip",
            "start_sec": start_sec if has_timestamps else None,
            "end_sec": end_sec if has_timestamps else None,
            "timestamp_start": format_timestamp(start_sec) if has_timestamps and start_sec is not None else None,
            "timestamp_end": format_timestamp(end_sec) if has_timestamps and end_sec is not None else None,
            "duration": f"{dur_sec:g}s" if dur_sec is not None else None,
            "duration_sec": dur_sec,
            "original_excerpt": excerpt,
            "verified_in_transcript": True,
            "cue_ids": [cue["cue_id"] for cue in matched],
            "start_segment_idx": matched[0]["index"],
            "end_segment_idx": matched[-1]["index"],
            "editing_notes": (
                f"Updated boundary ({format_timestamp(start_sec)} -> {format_timestamp(end_sec)}, {dur_sec:g}s). Verify clean breath-gap at in-point."
                if has_timestamps and start_sec is not None and end_sec is not None and dur_sec is not None
                else "Use the source recording to confirm the cut points."
            ),
            "srt_content": srt_content,
            "editorial_assessment": heuristics,
        }

    def brainstorm_topics_from_metadata(self, youtube_url: str) -> Dict[str, Any]:
        vid = extract_video_id(youtube_url)
        if not vid:
            return {"error": "Invalid YouTube URL.", "topics": []}
        title, channel = get_youtube_metadata(vid)
        if not title:
            return {
                "error": "Could not retrieve YouTube video metadata.",
                "video_id": vid,
                "topics": [],
            }
        return {
            "execution_mode": "deterministic",
            "mode": "metadata_brainstorm",
            "video_id": vid,
            "video_title": title,
            "channel_name": channel,
            "has_timestamps": False,
            "warning": "Generated from video title and channel metadata only. Does NOT identify actual spoken moments or timestamps.",
            "topics": [
                f"Opening premise to watch for: how the title '{title}' frames the guest's core thesis.",
                f"Host vs guest contrast: check where {channel or 'the host'} challenges assumptions.",
                "Practical takeaways: listen for concrete examples, numbers, or turning points and paste the transcript to mark exact timestamps.",
            ],
        }
