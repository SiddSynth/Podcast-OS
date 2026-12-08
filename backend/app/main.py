import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from backend.app.config import settings
from backend.app.database import engine, Base, SessionLocal
from backend.app import models
from backend.app.routers import (
    episodes,
    guests,
    podcastgpt,
    shorts,
    content,
    sponsors,
    kb,
    prompts,
    analytics,
    settings as settings_router,
)

Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="PodcastOS — The Cutting Room API",
    description="Episode-centric production backend for PodcastOS.",
    version="2.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(episodes.router)
app.include_router(guests.router)
app.include_router(podcastgpt.router)
app.include_router(shorts.router)
app.include_router(content.router)
app.include_router(sponsors.router)
app.include_router(kb.router)
app.include_router(prompts.router)
app.include_router(analytics.router)
app.include_router(settings_router.router)


@app.on_event("startup")
def preseed_database():
    db = SessionLocal()
    try:
        # 1. Pre-seed workflow-oriented Prompt Library
        if db.query(models.Prompt).count() == 0:
            default_prompts = [
                models.Prompt(
                    title="Source-Grounded Guest Brief",
                    prompt_text="Summarize verified milestones from the retrieved sources, list 3 open questions where evidence is thin, and propose 5 non-obvious discussion angles.",
                    category="Prepare",
                    tags="Research,Verification,Angles",
                    is_favorite=True,
                ),
                models.Prompt(
                    title="Follow-Up Probe Matrix",
                    prompt_text="For each main interview question, write one gentle follow-up when the guest gives a rehearsed answer and one concrete example prompt.",
                    category="Prepare",
                    tags="Interview,Shortlist,FollowUps",
                    is_favorite=True,
                ),
                models.Prompt(
                    title="Standalone Clip Audit",
                    prompt_text="Check whether this transcript excerpt makes sense to someone who has not heard the episode. Flag any pronoun or context gaps that need a 2-second setup card.",
                    category="Cutting Room",
                    tags="Clips,Clarity,Context",
                    is_favorite=True,
                ),
                models.Prompt(
                    title="Clean Edit Notes & B-Roll Cue Sheet",
                    prompt_text="Identify the exact in/out sentence boundaries, breath gaps to tighten, and 2 factual visual cutaways that illustrate the speaker's example.",
                    category="Cutting Room",
                    tags="Editing,B-Roll,Pacing",
                    is_favorite=False,
                ),
                models.Prompt(
                    title="Analytical Newsletter Digest",
                    prompt_text="Extract the central trade-off from this transcript passage into a 250-word newsletter note without inventing statistics or anecdotes.",
                    category="Repurpose",
                    tags="Newsletter,Analytical,Faithful",
                    is_favorite=True,
                ),
                models.Prompt(
                    title="5-Slide Carousel Outline",
                    prompt_text="Convert a single concrete argument from the transcript into 5 concise slides: premise, mechanism, contrast, example, and reader question.",
                    category="Repurpose",
                    tags="Carousel,Outline,Social",
                    is_favorite=False,
                ),
                models.Prompt(
                    title="Qualitative Sponsor Alignment Pitch",
                    prompt_text="Draft a short, respectful partnership note linking the upcoming episode's topic to the brand's product without inventing audience demographics or guarantees.",
                    category="Partnerships",
                    tags="Sponsors,Outreach,HostRead",
                    is_favorite=False,
                ),
                models.Prompt(
                    title="Pre-Recording Room & Gain Check",
                    prompt_text="Run through mic placement (4–6 inches off-axis), room reflection check, local backup recording verification, and -14 LUFS loudness target.",
                    category="Production",
                    tags="Audio,Checklist,Recording",
                    is_favorite=True,
                ),
            ]
            db.add_all(default_prompts)
            db.commit()

        # 2. Pre-seed Knowledge Base container + sample transcript metadata
        if db.query(models.KnowledgeBase).count() == 0:
            kb_obj = models.KnowledgeBase(
                name="Sample & Episode Transcripts",
                description="Session-isolated workspace transcripts and curated demo transcripts.",
            )
            db.add(kb_obj)
            db.commit()
            db.refresh(kb_obj)

        # 3. Pre-seed Curated Demo Episode (fictional Maya Nair Ep. 014)
        if db.query(models.Episode).filter(models.Episode.is_sample == True).count() == 0:
            from backend.app.routers.episodes import _seed_demo_episode
            _seed_demo_episode(db, session_id=None)

        # 4. Initialize ChromaDB index with fictional demo episodes
        try:
            podcastgpt.get_podcastgpt_agent()
        except Exception as vector_err:
            print(f"ChromaDB startup note: {vector_err}")

    except Exception as exc:
        print(f"Startup seed error: {exc}")
        db.rollback()
    finally:
        db.close()


@app.get("/health")
def health_check():
    db_ok = False
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db.close()
        db_ok = True
    except Exception:
        db_ok = False

    chroma_ok = False
    chroma_count = 0
    try:
        agent = podcastgpt.get_podcastgpt_agent()
        chroma_count = agent.collection.count()
        chroma_ok = True
    except Exception:
        chroma_ok = False

    gemini_ok = bool(settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY"))
    tavily_ok = bool(settings.TAVILY_API_KEY or os.environ.get("TAVILY_API_KEY"))

    return {
        "status": "ok" if (db_ok and chroma_ok) else "degraded",
        "database": "connected" if db_ok else "error",
        "chromadb": "ready" if chroma_ok else "error",
        "indexed_passages": chroma_count,
        "gemini_configured": gemini_ok,
        "tavily_configured": tavily_ok,
        "execution_mode": "live" if gemini_ok else "deterministic",
    }


@app.get("/")
def read_root():
    gemini_ok = bool(settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY"))
    return {
        "platform": "PodcastOS — The Cutting Room",
        "version": "2.1.0",
        "status": "online",
        "execution_mode": "live" if gemini_ok else "deterministic",
    }
