import os
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.config import settings

router = APIRouter(prefix="/settings", tags=["Settings"])

ALLOWED_RUNTIME_KEYS = {"GEMINI_API_KEY", "TAVILY_API_KEY", "GEMINI_MODEL"}


@router.get("")
def get_settings_status():
    gemini_configured = bool(settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY"))
    tavily_configured = bool(settings.TAVILY_API_KEY or os.environ.get("TAVILY_API_KEY"))

    return {
        "app_env": settings.APP_ENV,
        "gemini_configured": gemini_configured,
        "tavily_configured": tavily_configured,
        "gemini_model": settings.GEMINI_MODEL or os.environ.get("GEMINI_MODEL") or "gemini-flash-latest",
        "is_demo_mode": not gemini_configured,
        "execution_mode": "live" if gemini_configured else "deterministic",
        "allow_runtime_settings_write": bool(settings.ALLOW_RUNTIME_SETTINGS_WRITE),
        "max_upload_mb": round(settings.MAX_UPLOAD_BYTES / (1024 * 1024), 1),
        "auth_status": "Session-scoped workspace (no user accounts configured)",
    }


@router.post("")
def save_setting(payload: schemas.SettingCreate, db: Session = Depends(get_db)):
    if not settings.ALLOW_RUNTIME_SETTINGS_WRITE:
        raise HTTPException(
            status_code=403,
            detail=(
                "Runtime credential updates via HTTP are disabled for security. "
                "Configure GEMINI_API_KEY and TAVILY_API_KEY in backend/.env or hosting environment variables."
            ),
        )

    if payload.key not in ALLOWED_RUNTIME_KEYS:
        raise HTTPException(status_code=400, detail=f"Setting key '{payload.key}' is not writable.")

    db_setting = db.query(models.Setting).filter(models.Setting.key == payload.key).first()
    if not db_setting:
        db_setting = models.Setting(key=payload.key, value=payload.value)
        db.add(db_setting)
    else:
        db_setting.value = payload.value
    db.commit()

    os.environ[payload.key] = payload.value
    if payload.key == "GEMINI_API_KEY":
        settings.GEMINI_API_KEY = payload.value
    elif payload.key == "TAVILY_API_KEY":
        settings.TAVILY_API_KEY = payload.value
    elif payload.key == "GEMINI_MODEL":
        settings.GEMINI_MODEL = payload.value

    return {"status": "success", "message": f"Local dev setting '{payload.key}' updated."}
