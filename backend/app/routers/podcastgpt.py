import time
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.agents.podcast_gpt import PodcastGPTAgent

router = APIRouter(prefix="/podcastgpt", tags=["Conversation Search"])

_agent_instance = None


def get_podcastgpt_agent():
    global _agent_instance
    if _agent_instance is None:
        _agent_instance = PodcastGPTAgent()
    return _agent_instance


@router.post("/chat")
def podcastgpt_chat(
    payload: schemas.PodcastGPTInput,
    agent: PodcastGPTAgent = Depends(get_podcastgpt_agent),
    db: Session = Depends(get_db),
):
    start_time = time.time()
    try:
        response = agent.search_and_chat(
            query=payload.query,
            episode_title=payload.episode_title,
            use_demo=payload.use_demo,
        )
        latency = round((time.time() - start_time) * 1000, 2)
        db.add(
            models.AnalyticsEntry(
                module_name="Cutting Room Search",
                action="Semantic Transcript Query",
                execution_mode=response.get("execution_mode", "deterministic"),
                latency_ms=latency,
                token_count=agent.last_token_count,
                api_cost=None,
                meta_data={"query": payload.query},
            )
        )
        db.commit()
        return response
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/index")
def index_transcript(
    payload: schemas.PodcastGPTIndexInput,
    x_session_id: Optional[str] = Header(default=None),
    agent: PodcastGPTAgent = Depends(get_podcastgpt_agent),
    db: Session = Depends(get_db),
):
    start_time = time.time()
    try:
        chunk_count = agent.add_transcript(
            name=payload.episode_name.replace(" ", "_"),
            transcript_text=payload.transcript_text,
            guest=payload.guest_name,
            episode_name=payload.episode_name,
            source_link=payload.source_link,
            session_id=x_session_id,
        )

        latency = round((time.time() - start_time) * 1000, 2)
        db.add(
            models.AnalyticsEntry(
                module_name="Cutting Room Search",
                action="Index Transcript",
                execution_mode="deterministic",
                latency_ms=latency,
                token_count=None,
                api_cost=None,
                meta_data={"episode": payload.episode_name, "chunks": chunk_count},
            )
        )
        db.commit()
        return {
            "status": "success",
            "chunk_count": chunk_count,
            "message": f"Indexed '{payload.episode_name}' ({chunk_count} passage chunks) into ChromaDB.",
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
