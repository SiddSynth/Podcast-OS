import time
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.agents.repurposer import ContentRepurposerAgent
from backend.app.gemini import GeminiError

router = APIRouter(prefix="/content", tags=["Repurpose"])


@router.post("/repurpose")
def repurpose_content(payload: schemas.ContentRepurposerInput, db: Session = Depends(get_db)):
    start_time = time.time()
    agent = ContentRepurposerAgent(allow_gemini=payload.use_gemini and not payload.use_demo)
    try:
        repurposed_data = agent.run(
            transcript_text=payload.transcript_text,
            tone=payload.tone,
            cta=payload.cta,
            source_episode=payload.source_episode,
            use_demo=payload.use_demo,
            length=payload.length,
        )
        latency = round((time.time() - start_time) * 1000, 2)
        db.add(
            models.AnalyticsEntry(
                module_name="Repurpose",
                action="Generate Editorial Drafts",
                execution_mode=repurposed_data.get("execution_mode", "deterministic"),
                latency_ms=latency,
                token_count=agent.last_token_count,
                api_cost=None,
                meta_data=None,
            )
        )
        db.commit()
        return repurposed_data
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except GeminiError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
