from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, SecretStr, StrictBool
from backend.app.config import settings
from backend.app.gemini import connection, GeminiError

router = APIRouter(prefix="/settings", tags=["Settings"])


class GeminiInput(BaseModel):
    key: SecretStr
    model: str = Field(max_length=100)
    remember: StrictBool = False


@router.get("")
def get_settings_status():
    return {
        "runtime": "private",
        "gemini": connection.public_status(),
        "gemini_features": ["Repurpose"],
        "execution_mode": "deterministic",
        "max_upload_mb": settings.MAX_UPLOAD_BYTES / (1024 * 1024),
    }


@router.post("")
def reject_legacy_settings_write():
    raise HTTPException(403, "Use the private Settings Gemini connection controls.")


@router.put("/gemini")
def connect_gemini(payload: GeminiInput):
    try:
        return connection.configure(payload.key.get_secret_value().strip(), payload.model.strip(), remember=payload.remember)
    except GeminiError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/gemini/test")
def test_gemini():
    try:
        return connection.test()
    except GeminiError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.delete("/gemini")
def disconnect_gemini():
    try:
        return connection.disconnect()
    except GeminiError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
