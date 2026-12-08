from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from backend.app.database import get_db
from backend.app import models, schemas

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("", response_model=schemas.AnalyticsSummary)
def get_analytics_summary(db: Session = Depends(get_db)):
    total_episodes = db.query(models.Episode).count()
    total_research = db.query(models.ResearchReport).count()
    total_documents = db.query(models.Document).filter(models.Document.status == "processed").count()
    total_chunks = db.query(func.sum(models.Document.chunk_count)).filter(models.Document.status == "processed").scalar() or 0

    measured_runs = db.query(models.AnalyticsEntry).count()
    avg_latency = db.query(func.avg(models.AnalyticsEntry.latency_ms)).filter(models.AnalyticsEntry.latency_ms.isnot(None)).scalar()

    measured_token_sum = (
        db.query(func.sum(models.AnalyticsEntry.token_count))
        .filter(models.AnalyticsEntry.token_count.isnot(None))
        .scalar()
    )
    has_measured_tokens = measured_token_sum is not None

    # Execution mode breakdown
    mode_rows = (
        db.query(models.AnalyticsEntry.execution_mode, func.count(models.AnalyticsEntry.id))
        .group_by(models.AnalyticsEntry.execution_mode)
        .all()
    )
    mode_breakdown = {str(m or "deterministic"): int(cnt) for m, cnt in mode_rows}

    guests = (
        db.query(models.Guest.name, func.count(models.ResearchReport.id).label("cnt"))
        .join(models.ResearchReport, models.ResearchReport.guest_id == models.Guest.id)
        .group_by(models.Guest.name)
        .order_by(desc("cnt"))
        .limit(5)
        .all()
    )
    most_searched_guests = [{"name": g[0], "count": g[1]} for g in guests]

    query_rows = (
        db.query(models.AnalyticsEntry.meta_data)
        .filter(models.AnalyticsEntry.action == "Semantic Transcript Query")
        .order_by(models.AnalyticsEntry.timestamp.desc())
        .limit(15)
        .all()
    )
    query_counts = {}
    for (meta,) in query_rows:
        if meta and meta.get("query"):
            q = meta["query"]
            query_counts[q] = query_counts.get(q, 0) + 1
    top_queries = [{"query": q, "count": c} for q, c in list(query_counts.items())[:5]]

    return schemas.AnalyticsSummary(
        total_episodes=total_episodes,
        total_research=total_research,
        total_documents=total_documents,
        total_indexed_chunks=int(total_chunks),
        measured_runs=measured_runs,
        token_usage=int(measured_token_sum) if has_measured_tokens else None,
        token_usage_measured=has_measured_tokens,
        estimated_api_cost=None,  # Never fabricate billing figures without metered pricing
        avg_latency_ms=round(float(avg_latency), 2) if avg_latency is not None else None,
        most_searched_guests=most_searched_guests,
        top_queries=top_queries,
        mode_breakdown=mode_breakdown,
    )
