from time import perf_counter

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.app import models, schemas
from backend.app.agents.podcast_gpt import sample_sources, search_sources
from backend.app.database import get_db

router = APIRouter(prefix="/podcastgpt", tags=["Conversation Search"])


@router.post("/chat")
def podcastgpt_chat(payload: schemas.PodcastGPTInput, db: Session = Depends(get_db)):
    start = perf_counter()
    if payload.use_demo:
        sources = sample_sources()
    else:
        query = db.query(models.Episode).filter(models.Episode.raw_transcript.is_not(None))
        if payload.episode_id is not None:
            query = query.filter(models.Episode.id == payload.episode_id)
        elif payload.episode_title:
            query = query.filter(models.Episode.title == payload.episode_title)
        sources = [
            {"title": ep.title, "text": ep.raw_transcript, "episode_id": ep.id, "source_link": ep.youtube_url}
            for ep in query.order_by(models.Episode.id)
        ]
        if payload.episode_id is None and not payload.episode_title:
            documents = db.query(models.Document, models.DocumentSource).join(models.DocumentSource)
            sources.extend({"title": doc.name, "text": source.extracted_text, "document_id": doc.id}
                           for doc, source in documents.order_by(models.Document.id))
    result = search_sources(payload.query, sources, payload.use_demo)
    db.add(models.AnalyticsEntry(
        module_name="Cutting Room Search", action="Search passages",
        execution_mode=result["execution_mode"], latency_ms=(perf_counter() - start) * 1000,
    ))
    db.commit()
    return result

@router.post("/index")
def index_transcript(payload: schemas.PodcastGPTIndexInput, db: Session = Depends(get_db)):
    from backend.app.routers.episodes import create_episode
    episode = create_episode(schemas.EpisodeCreate(
        title=payload.episode_name, guest_name=payload.guest_name, raw_transcript=payload.transcript_text,
    ), db=db)
    return {"status": "success", "episode_id": episode.id, "chunk_count": len(episode.segments_json)}
