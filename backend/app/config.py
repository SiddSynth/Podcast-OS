import os
from typing import List
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    APP_ENV: str = "development"
    DATABASE_URL: str = "sqlite:///./database/podcast_os.db"
    CHROMA_PERSIST_DIRECTORY: str = "./chroma"
    UPLOADS_DIRECTORY: str = "./uploads"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-flash-latest"
    TAVILY_API_KEY: str = ""
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    ALLOW_RUNTIME_SETTINGS_WRITE: bool = False
    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB

    @property
    def is_demo_mode(self) -> bool:
        return not bool(self.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY"))

    @property
    def allowed_origins_list(self) -> List[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        extra = "ignore"


settings = Settings()

db_path = settings.DATABASE_URL.replace("sqlite:///", "")
if settings.DATABASE_URL.startswith("sqlite:///") and os.path.dirname(db_path):
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
os.makedirs(settings.CHROMA_PERSIST_DIRECTORY, exist_ok=True)
os.makedirs(settings.UPLOADS_DIRECTORY, exist_ok=True)
