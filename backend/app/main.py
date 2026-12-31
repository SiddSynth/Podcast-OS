from contextlib import asynccontextmanager
from ipaddress import IPv6Address, ip_address
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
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
    workspace,
    settings as settings_router,
)

from backend.app.agents.transcript_parser import TranscriptError, parse_transcript
from backend.app.agents.shorts_finder import ShortsFinderAgent

@asynccontextmanager
async def lifespan(_app):
    Base.metadata.create_all(bind=engine)
    preseed_database()
    try:
        yield
    finally:
        engine.dispose()


app = FastAPI(
    title="PodcastOS — The Cutting Room API",
    description="Single-owner private workspace.",
    version="2.2.0",
    lifespan=lifespan,
    docs_url=None, redoc_url=None, openapi_url=None,
)


def is_loopback_peer(host: str) -> bool:
    try:
        address = ip_address(host)
    except ValueError:
        return False
    if isinstance(address, IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return address.is_loopback


@app.middleware("http")
async def guard_private_workspace(request: Request, call_next):
    allowed_hosts = {"localhost", "127.0.0.1", "::1"}
    if settings.COMPOSE_PRIVATE_NETWORK:
        allowed_hosts.add("backend")
    try:
        host = urlsplit("//" + request.headers.get("host", "")).hostname
    except ValueError:
        host = None
    if host not in allowed_hosts or request.headers.get("origin") is not None:
        return JSONResponse({"detail": "Access this workspace through the local PodcastOS app."}, status_code=403)
    if not settings.COMPOSE_PRIVATE_NETWORK and (not request.client or not is_loopback_peer(request.client.host)):
        return JSONResponse({"detail": "Access this workspace through the local PodcastOS app."}, status_code=403)
    if request.method not in {"GET", "HEAD"}:
        if request.headers.get("x-podcastos-local") != "1":
            return JSONResponse({"detail": "A local workspace request is required."}, status_code=403)
        length = request.headers.get("content-length", "0")
        if request.headers.get("transfer-encoding") is not None or not length.isdecimal():
            return JSONResponse({"detail": "Content length required."}, status_code=411)
        if len(length) > 10 or int(length) > settings.MAX_UPLOAD_BYTES + 65536:
            return JSONResponse({"detail": "Request is too large."}, status_code=413)
    result = await call_next(request)
    result.headers["Cache-Control"] = "no-store"
    return result


@app.exception_handler(RequestValidationError)
async def invalid_request(_request, error):
    fields = [str(item["loc"][-1]) for item in error.errors() if item.get("loc")]
    detail = "Check the supplied fields"
    if fields:
        detail += " (" + ", ".join(fields) + ")"
    return JSONResponse({"detail": detail + "."}, status_code=422)


@app.exception_handler(TranscriptError)
async def invalid_transcript(_request, error):
    return JSONResponse({"detail": str(error)}, status_code=422)


app.include_router(episodes.router)
app.include_router(guests.router)
app.include_router(podcastgpt.router)
app.include_router(shorts.router)
app.include_router(content.router)
app.include_router(sponsors.router)
app.include_router(kb.router)
app.include_router(prompts.router)
app.include_router(analytics.router)
app.include_router(workspace.router)
app.include_router(settings_router.router)


def preseed_database():
    db = SessionLocal()
    try:
        migrate_workspace(db)
        if db.query(models.Setting).filter_by(key="workspace_initialized").first():
            return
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
                description="Documents on this private installation.",
            )
            db.add(kb_obj)
            db.commit()
            db.refresh(kb_obj)

        # 3. Pre-seed Curated Demo Episode (fictional Maya Nair Ep. 014)
        if db.query(models.Episode).filter(models.Episode.is_sample == True).count() == 0:
            from backend.app.routers.episodes import _seed_demo_episode
            _seed_demo_episode(db, session_id=None)

        db.add(models.Setting(key="workspace_initialized", value="1"))
        db.commit()
    finally:
        db.close()


def migrate_workspace(db):
    if db.query(models.Setting).filter_by(key="workspace_data_v2").first():
        return
    db.query(models.Setting).filter(models.Setting.key.in_(
        ("GEMINI_API_KEY", "TAVILY_API_KEY", "GEMINI_MODEL")
    )).delete(synchronize_session=False)
    db.query(models.AnalyticsEntry).update({models.AnalyticsEntry.meta_data: None})
    for doc in db.query(models.Document).filter_by(status="processed"):
        try:
            raw, content = kb.document_source(doc, db)
            cues = parse_transcript(content)["segments"]
        except (OSError, ValueError):
            continue
        if db.get(models.DocumentSource, doc.id) is None:
            db.add(models.DocumentSource(document_id=doc.id, raw_bytes=raw, extracted_text=content))
        doc.chunk_count = len(cues)
    finder = ShortsFinderAgent()
    for ep in db.query(models.Episode).filter(models.Episode.raw_transcript.is_not(None)):
        if ep.is_sample and ep.title == episodes.SAMPLE_EPISODE_1["title"]:
            ep.raw_transcript = episodes.SAMPLE_EPISODE_1["raw_transcript"]
        try:
            result = finder.run(transcript_text=ep.raw_transcript)
        except TranscriptError:
            result = {}
        ep.segments_json = result.get("segments", [])
        ep.has_timestamps = result.get("has_timestamps", False)
        ep.clips_json = result.get("clips", [])
        revised = []
        for clip in ep.shortlisted_clips_json or []:
            try:
                if clip.get("start_sec") is None or clip.get("end_sec") is None:
                    raise TranscriptError("No complete bounds.")
                clip = {**clip, **finder.recalculate_clip(
                    ep.raw_transcript, clip["start_sec"], clip["end_sec"], clip_title=clip.get("title")
                )}
            except TranscriptError:
                clip = {**clip, "srt_content": None, "verified_in_transcript": False,
                        "editing_notes": "Re-select this saved passage using the source transcript."}
            revised.append(clip)
        ep.shortlisted_clips_json = revised
    db.add(models.Setting(key="workspace_data_v2", value="1"))
    db.commit()


@app.get("/health")
def health_check():
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse({"status": "degraded", "database": "unavailable"}, status_code=503)
    return {"status": "ok", "database": "SQLite", "search_engine": "Lexical passage search",
            "runtime": "private", "execution_mode": "deterministic"}


@app.get("/")
def read_root():
    return {"platform": "PodcastOS", "version": "2.2.0", "runtime": "private"}
