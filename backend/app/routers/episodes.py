from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.agents.sample_episodes import SAMPLE_EPISODE_1
from backend.app.agents.transcript_parser import parse_transcript, segments_from_youtube_snippets, build_srt_from_segments, cue_text, TranscriptError
from backend.app.agents.shorts_finder import (
    ShortsFinderAgent,
    extract_video_id,
    get_youtube_metadata,
    fetch_youtube_snippets,
)

router = APIRouter(prefix="/episodes", tags=["Episodes Workspace"])


def _seed_demo_episode(db: Session, session_id: Optional[str]) -> models.Episode:
    ep_data = SAMPLE_EPISODE_1
    parsed = parse_transcript(ep_data["raw_transcript"])
    finder = ShortsFinderAgent()
    demo_res = finder.run(use_demo=True)

    ep = models.Episode(
        session_id=session_id,
        title=ep_data["title"],
        guest_name=ep_data["guest_name"],
        source_type="sample",
        raw_transcript=ep_data["raw_transcript"],
        segments_json=parsed["segments"],
        has_timestamps=parsed["has_timestamps"],
        clips_json=demo_res.get("clips", []),
        shortlisted_clips_json=[],
        is_sample=True,
    )
    db.add(ep)
    db.commit()
    db.refresh(ep)
    return ep


@router.get("", response_model=List[schemas.EpisodeResponse])
def list_episodes(
    db: Session = Depends(get_db),
):
    return db.query(models.Episode).order_by(models.Episode.updated_at.desc()).all()


@router.post("/demo", response_model=schemas.EpisodeResponse)
def load_curated_demo_episode(
    db: Session = Depends(get_db),
):
    existing = (
        db.query(models.Episode)
        .filter(models.Episode.is_sample == True)
        .filter(models.Episode.title == SAMPLE_EPISODE_1["title"])
        .first()
    )
    if existing:
        return existing
    return _seed_demo_episode(db, None)


@router.post("", response_model=schemas.EpisodeResponse)
def create_episode(
    payload: schemas.EpisodeCreate,
    db: Session = Depends(get_db),
):
    raw_transcript = (payload.raw_transcript or "").strip()
    yt_url = (payload.youtube_url or "").strip() or None
    yt_vid = extract_video_id(yt_url) if yt_url else None
    title = payload.title.strip() or "Untitled Episode"
    segments = []
    has_timestamps = False

    if yt_url and not yt_vid:
        raise HTTPException(422, "Enter a valid YouTube link or import a local transcript.")
    if yt_vid and not raw_transcript:
        yt_title, yt_channel = get_youtube_metadata(yt_vid)
        if yt_title and title == "Untitled Episode":
            title = yt_title
        snippets, _ = fetch_youtube_snippets(yt_vid)
        if not snippets:
            raise HTTPException(422, "YouTube captions are unavailable. Import a TXT, SRT or VTT file.")
        parsed = segments_from_youtube_snippets(snippets)
        raw_transcript = build_srt_from_segments(parsed["segments"])
        if not raw_transcript:
            raise HTTPException(422, "The caption track contained no timed speech.")
    if raw_transcript:
        parsed = parse_transcript(raw_transcript)
        segments = parsed["segments"]
        has_timestamps = parsed["has_timestamps"]
    elif payload.source_type != "guest":
        raise HTTPException(422, "Paste or import a transcript to create an episode.")

    clips = []
    if raw_transcript:
        finder = ShortsFinderAgent()
        analysis = finder.run(transcript_text=raw_transcript, episode_title=title)
        clips = analysis.get("clips", [])
    ep = models.Episode(
        title=title,
        guest_name=payload.guest_name,
        source_type=payload.source_type,
        youtube_url=yt_url,
        youtube_video_id=yt_vid,
        raw_transcript=raw_transcript or None,
        segments_json=segments,
        has_timestamps=has_timestamps,
        clips_json=clips,
        shortlisted_clips_json=[],
        is_sample=False,
    )
    db.add(ep)
    db.commit()
    db.refresh(ep)
    return ep


@router.get("/{episode_id}", response_model=schemas.EpisodeResponse)
def get_episode(episode_id: int, db: Session = Depends(get_db)):
    ep = db.query(models.Episode).filter(models.Episode.id == episode_id).first()
    if not ep:
        raise HTTPException(status_code=404, detail="Episode not found")
    return ep


def normalize_saved_clips(raw_transcript: str | None, candidates: list) -> list:
    if not candidates:
        return []
    finder = ShortsFinderAgent()
    cues = parse_transcript(raw_transcript or "")["segments"]
    cue_map = {cue["cue_id"]: cue for cue in cues}
    normalized = []
    for candidate in candidates:
        start, end = candidate.get("start_sec"), candidate.get("end_sec")
        if type(start) in (int, float) and type(end) in (int, float):
            selection = finder.recalculate_clip(raw_transcript or "", start, end, clip_title=candidate.get("title"))
            if candidate.get("original_excerpt") != selection["original_excerpt"]:
                raise TranscriptError("Re-select the clip from the current transcript before saving.")
        else:
            labels = candidate.get("cue_ids")
            if not isinstance(labels, list) or not labels or any(type(label) is not str or label not in cue_map for label in labels):
                raise TranscriptError("The clip must reference cues from this episode.")
            selected = [cue_map[label] for label in labels]
            excerpt = " ".join(map(cue_text, selected))
            if excerpt != candidate.get("original_excerpt"):
                raise TranscriptError("The saved excerpt must match the source cues.")
            assessment = candidate.get("editorial_assessment")
            if not isinstance(assessment, dict):
                assessment = {}
            selection = {"original_excerpt": excerpt, "srt_content": None, "end_sec": None,
                         "timestamp_end": None, "duration": None, "duration_sec": None,
                         "start_sec": selected[0]["start_sec"], "timestamp_start": selected[0]["timestamp"],
                         "editorial_assessment": {**assessment, "timing_verified": False},
                         "verified_in_transcript": True}
        normalized.append({**candidate, **selection})
    return normalized


def clip_selection_key(candidate: dict) -> tuple:
    """Identify a source cut independently of editable notes or generated copy."""
    cues = candidate.get("cue_ids")
    return (
        candidate.get("id"), candidate.get("start_sec"), candidate.get("end_sec"),
        tuple(cues) if isinstance(cues, list) else (), candidate.get("original_excerpt"),
    )


@router.put("/{episode_id}/shortlist", response_model=schemas.EpisodeResponse)
def save_clip_selection(
    episode_id: int, payload: schemas.ClipShortlistUpdate, db: Session = Depends(get_db)
):
    # Acquire SQLite's write reservation before reading so parallel edits merge.
    db.execute(text("BEGIN IMMEDIATE"))
    ep = db.get(models.Episode, episode_id)
    if ep is None:
        raise HTTPException(404, "Episode not found.")
    candidate = payload.clip
    if payload.saved:
        candidate = normalize_saved_clips(ep.raw_transcript, [candidate])[0]
    selection_key = clip_selection_key(candidate)
    current = ep.shortlisted_clips_json or []
    if payload.saved:
        if not any(clip_selection_key(clip) == selection_key for clip in current):
            if len(current) >= 200:
                raise HTTPException(422, "Remove a clip before adding more to this shortlist.")
            ep.shortlisted_clips_json = [*current, candidate]
    else:
        ep.shortlisted_clips_json = [clip for clip in current if clip_selection_key(clip) != selection_key]
    db.commit()
    db.refresh(ep)
    return ep


@router.patch("/{episode_id}", response_model=schemas.EpisodeResponse)
def update_episode(episode_id: int, payload: schemas.EpisodeUpdate, db: Session = Depends(get_db)):
    ep = db.query(models.Episode).filter(models.Episode.id == episode_id).first()
    if not ep:
        raise HTTPException(status_code=404, detail="Episode not found")

    data = payload.model_dump(exclude_unset=True)
    if data.get("title") is None:
        data.pop("title", None)
    if "raw_transcript" in data:
        parsed = parse_transcript(data["raw_transcript"] or "")
        ep.segments_json = parsed["segments"]
        ep.has_timestamps = parsed["has_timestamps"]
        ep.clips_json = ShortsFinderAgent().run(transcript_text=data["raw_transcript"]).get("clips", [])
        ep.shortlisted_clips_json = []
    if "youtube_url" in data:
        ep.youtube_video_id = extract_video_id(data["youtube_url"]) if data["youtube_url"] else None
    if "shortlisted_clips_json" in data:
        data["shortlisted_clips_json"] = normalize_saved_clips(
            data.get("raw_transcript", ep.raw_transcript), data["shortlisted_clips_json"]
        )
    for k, v in data.items():
        setattr(ep, k, v)

    db.commit()
    db.refresh(ep)
    return ep


@router.delete("/{episode_id}")
def delete_episode(episode_id: int, db: Session = Depends(get_db)):
    ep = db.query(models.Episode).filter(models.Episode.id == episode_id).first()
    if not ep:
        raise HTTPException(status_code=404, detail="Episode not found")
    db.delete(ep)
    db.commit()
    return {"status": "deleted", "id": episode_id}
