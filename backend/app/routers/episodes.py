from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.agents.sample_episodes import SAMPLE_EPISODE_1, SAMPLE_EPISODE_2
from backend.app.agents.transcript_parser import parse_transcript, segments_from_youtube_snippets
from backend.app.agents.shorts_finder import (
    ShortsFinderAgent,
    extract_video_id,
    get_youtube_metadata,
    fetch_youtube_snippets,
)
from backend.app.routers.podcastgpt import get_podcastgpt_agent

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
    x_session_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(models.Episode)
    if x_session_id:
        query = query.filter(
            (models.Episode.session_id == x_session_id) | (models.Episode.is_sample == True)
        )
    else:
        query = query.filter(models.Episode.is_sample == True)
    return query.order_by(models.Episode.updated_at.desc()).all()


@router.post("/demo", response_model=schemas.EpisodeResponse)
def load_curated_demo_episode(
    x_session_id: Optional[str] = Header(default=None),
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
    return _seed_demo_episode(db, x_session_id)


@router.post("", response_model=schemas.EpisodeResponse)
def create_episode(
    payload: schemas.EpisodeCreate,
    x_session_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    pgpt_agent=Depends(get_podcastgpt_agent),
):
    raw_transcript = (payload.raw_transcript or "").strip()
    yt_url = (payload.youtube_url or "").strip() or None
    yt_vid = extract_video_id(yt_url) if yt_url else None
    title = payload.title.strip() or "Untitled Episode"
    segments = []
    has_timestamps = False

    if yt_vid and not raw_transcript:
        yt_title, yt_channel = get_youtube_metadata(yt_vid)
        if yt_title and title == "Untitled Episode":
            title = yt_title
        snippets, _ = fetch_youtube_snippets(yt_vid)
        if snippets:
            parsed = segments_from_youtube_snippets(snippets)
            segments = parsed["segments"]
            has_timestamps = parsed["has_timestamps"]
            raw_transcript = "\n".join(
                f"[{s['timestamp']}] {s['text']}" if s.get("timestamp") else s["text"]
                for s in segments
            )
    elif raw_transcript:
        parsed = parse_transcript(raw_transcript)
        segments = parsed["segments"]
        has_timestamps = parsed["has_timestamps"]

    clips = []
    if raw_transcript:
        finder = ShortsFinderAgent()
        analysis = finder.run(transcript_text=raw_transcript, episode_title=title)
        clips = analysis.get("clips", [])
        try:
            pgpt_agent.add_transcript(
                name=title.replace(" ", "_"),
                transcript_text=raw_transcript,
                guest=payload.guest_name,
                episode_name=title,
                is_sample=payload.is_sample,
                source_link=yt_url,
                session_id=x_session_id,
            )
        except Exception as exc:
            print(f"Chroma index warning on episode create: {exc}")

    ep = models.Episode(
        session_id=x_session_id,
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
        is_sample=payload.is_sample,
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


@router.patch("/{episode_id}", response_model=schemas.EpisodeResponse)
def update_episode(episode_id: int, payload: schemas.EpisodeUpdate, db: Session = Depends(get_db)):
    ep = db.query(models.Episode).filter(models.Episode.id == episode_id).first()
    if not ep:
        raise HTTPException(status_code=404, detail="Episode not found")

    data = payload.model_dump(exclude_unset=True)
    if "raw_transcript" in data and data["raw_transcript"] is not None:
        parsed = parse_transcript(data["raw_transcript"])
        ep.segments_json = parsed["segments"]
        ep.has_timestamps = parsed["has_timestamps"]
    if "youtube_url" in data and data["youtube_url"]:
        ep.youtube_video_id = extract_video_id(data["youtube_url"])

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
