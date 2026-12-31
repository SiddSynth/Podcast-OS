from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT / "backend" / ".env", env_file_encoding="utf-8", extra="ignore"
    )
    DATABASE_URL: str = "sqlite:///./database/podcast_os.db"
    UPLOADS_DIRECTORY: str = "./uploads"
    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024
    # The Compose backend accepts its service hostname on the private container network.
    COMPOSE_PRIVATE_NETWORK: bool = False


settings = Settings()
if not settings.DATABASE_URL.startswith("sqlite:///"):
    raise RuntimeError("The private installation requires a local SQLite database.")
db_file = Path(settings.DATABASE_URL.removeprefix("sqlite:///"))
if str(db_file) != ":memory:":
    db_file = (ROOT / db_file).resolve()
    db_file.parent.mkdir(parents=True, exist_ok=True)
    settings.DATABASE_URL = f"sqlite:///{db_file.as_posix()}"
uploads = (ROOT / settings.UPLOADS_DIRECTORY).resolve()
uploads.mkdir(parents=True, exist_ok=True)
settings.UPLOADS_DIRECTORY = str(uploads)
