import time
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.agents.sponsor_outreach import SponsorOutreachAgent

router = APIRouter(prefix="/sponsors", tags=["Partnerships"])


@router.post("/outreach")
def generate_sponsor_outreach(payload: schemas.SponsorOutreachInput, db: Session = Depends(get_db)):
    start_time = time.time()
    agent = SponsorOutreachAgent()
    try:
        metrics_dict = payload.audience_metrics.model_dump() if payload.audience_metrics else None
        outreach_data = agent.run(
            brand_name=payload.brand_name,
            brand_website=payload.brand_website,
            campaign_goal=payload.campaign_goal,
            target_guest=payload.target_guest,
            audience_metrics=metrics_dict,
            use_demo=payload.use_demo,
        )
        latency = round((time.time() - start_time) * 1000, 2)
        db.add(
            models.AnalyticsEntry(
                module_name="Partnerships",
                action="Draft Sponsor Outreach",
                execution_mode=outreach_data.get("execution_mode", "deterministic"),
                latency_ms=latency,
                token_count=agent.last_token_count,
                api_cost=None,
                meta_data={"brand": payload.brand_name},
            )
        )
        db.commit()
        return outreach_data
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Partnerships draft failed: {exc}")
