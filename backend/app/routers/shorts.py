import time
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.agents.shorts_finder import ShortsFinderAgent
from backend.app.agents.transcript_parser import TranscriptError

router = APIRouter(prefix="/shorts", tags=["Cutting Room & Clips"])


@router.post("/find")
def find_clips(payload: schemas.ShortsFinderInput, db: Session = Depends(get_db)):
    start_time = time.time()
    agent = ShortsFinderAgent()
    try:
        result = agent.run(
            transcript_text=payload.transcript_text,
            youtube_url=payload.youtube_url,
            episode_title=payload.episode_title,
            use_demo=payload.use_demo,
        )
        latency = round((time.time() - start_time) * 1000, 2)
        db.add(
            models.AnalyticsEntry(
                module_name="Cutting Room",
                action="Analyze Transcript & Clips",
                execution_mode=result.get("execution_mode", "deterministic"),
                latency_ms=latency,
                token_count=agent.last_token_count,
                api_cost=None,
                meta_data={
                    "clip_count": len(result.get("clips", [])),
                    "has_timestamps": result.get("has_timestamps", False),
                },
            )
        )
        db.commit()
        return result
    except TranscriptError:
        raise


@router.post("/recalculate")
def recalculate_clip_boundaries(payload: schemas.ShortsRecalculateInput):
    agent = ShortsFinderAgent()
    return agent.recalculate_clip(
        transcript_text=payload.transcript_text,
        start_sec=payload.start_sec,
        end_sec=payload.end_sec,
        custom_excerpt=payload.custom_excerpt,
        clip_title=payload.clip_title,
    )


@router.post("/brainstorm-topics")
def brainstorm_topics(payload: schemas.ShortsFinderInput):
    if not payload.youtube_url:
        raise HTTPException(status_code=400, detail="youtube_url is required for metadata topic brainstorming.")
    agent = ShortsFinderAgent()
    result = agent.brainstorm_topics_from_metadata(payload.youtube_url)
    if "error" in result:
        raise HTTPException(status_code=422, detail=result["error"])
    return result
