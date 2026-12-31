import time
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.agents.guest_researcher import GuestResearcherAgent

router = APIRouter(prefix="/guests", tags=["Guests & Prepare"])


@router.post("/research", response_model=schemas.ResearchReportResponse)
def research_guest(payload: schemas.GuestResearchInput, db: Session = Depends(get_db)):
    start_time = time.time()
    guest_name = "Maya Nair" if payload.use_demo else payload.name.strip()
    if not guest_name:
        raise HTTPException(status_code=400, detail="Guest name is required unless use_demo=true.")

    guest = db.query(models.Guest).filter_by(
        name=guest_name, company=payload.company, website=payload.website
    ).first()
    if not guest:
        guest = models.Guest(
            name=guest_name,
            company=payload.company,
            website=payload.website,
            linkedin=payload.linkedin,
            twitter=payload.twitter,
        )
        db.add(guest)
        db.commit()
        db.refresh(guest)

    agent = GuestResearcherAgent()
    try:
        report_data = agent.run(
            name=guest_name,
            company=payload.company,
            website=payload.website,
            linkedin=payload.linkedin,
            twitter=payload.twitter,
            use_demo=payload.use_demo,
        )
        mode = report_data.get("execution_mode", "deterministic")
        status = report_data.get("status", "completed")

        report = models.ResearchReport(
            guest_id=guest.id,
            summary=report_data.get("summary", ""),
            career_timeline=report_data.get("career_timeline", []),
            funding_investments=[],
            analysis_raw=report_data,
            questions_generated=report_data.get("questions", []),
            sources=report_data.get("sources", []),
            execution_mode=mode,
            status=status,
        )
        db.add(report)
        db.commit()
        db.refresh(report)

        latency = round((time.time() - start_time) * 1000, 2)
        db.add(
            models.AnalyticsEntry(
                module_name="Prepare / Guest Research",
                action="Generate Interview Wall",
                execution_mode=mode,
                latency_ms=latency,
                token_count=agent.last_token_count,
                api_cost=None,
                meta_data={"sources_count": len(report_data.get("sources", []))},
            )
        )
        db.commit()
        return report
    except Exception:
        db.rollback()
        report = models.ResearchReport(
            guest_id=guest.id,
            summary="Research request failed.",
            execution_mode="unavailable",
            status="failed",
        )
        db.add(report)
        db.commit()
        raise HTTPException(status_code=502, detail="Guest research failed. Verify the source or retry.") from None


@router.get("", response_model=List[schemas.GuestResponse])
def get_guests(db: Session = Depends(get_db)):
    return db.query(models.Guest).order_by(models.Guest.created_at.desc()).all()


@router.get("/reports", response_model=List[schemas.ResearchReportResponse])
def get_reports(db: Session = Depends(get_db)):
    return db.query(models.ResearchReport).order_by(models.ResearchReport.created_at.desc()).all()


@router.get("/report/{report_id}", response_model=schemas.ResearchReportResponse)
def get_report_by_id(report_id: int, db: Session = Depends(get_db)):
    report = db.query(models.ResearchReport).filter(models.ResearchReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    return report

class ShortlistQuestion(BaseModel):
    id: str = Field(max_length=100)
    category: str = Field(max_length=100)
    text: str = Field(min_length=1, max_length=4000)


class ShortlistInput(BaseModel):
    shortlist: list[ShortlistQuestion] = Field(max_length=200)
    episode_id: int | str | None = None


@router.put("/report/{report_id}/shortlist")
def save_shortlist(report_id: int, payload: ShortlistInput, db: Session = Depends(get_db)):
    report = db.get(models.ResearchReport, report_id)
    if report is None or report.analysis_raw is None:
        raise HTTPException(404, "Research report not found.")
    questions = [item.model_dump() for item in payload.shortlist]
    if isinstance(payload.episode_id, int):
        episode = db.get(models.Episode, payload.episode_id)
        if episode is None:
            raise HTTPException(404, "Episode not found.")
        episode.research_report_id = report_id
        episode.selected_questions_json = questions
    else:
        report.analysis_raw = {**report.analysis_raw, "shortlist": questions}
    db.commit()
    return {"status": "saved"}
