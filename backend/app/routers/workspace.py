from base64 import b64encode
from json import dumps
from tempfile import TemporaryFile

from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, delete, text
from sqlalchemy.orm import Session

from backend.app import models
from backend.app.database import get_db
from backend.app.gemini import connection, GeminiError
from backend.app.routers.kb import document_source, legacy_path

router = APIRouter(prefix="/workspace", tags=["Workspace"])
TABLES = (
    models.AnalyticsEntry, models.QuestionSet, models.ResearchReport, models.Guest,
    models.Episode, models.Prompt, models.DocumentSource, models.Document, models.KnowledgeBase, models.User,
)


def _records(db, model):
    return db.scalars(select(model).order_by(model.id).execution_options(yield_per=32))


def _export_rows(db, model):
    fields = [column.key for column in model.__table__.columns if column.key not in ("path", "session_id")]
    return ({field: getattr(row, field) for field in fields} for row in _records(db, model))


def _uploads(db):
    for doc in _records(db, models.Document):
        try:
            raw, _ = document_source(doc, db)
        except (ValueError, OSError):
            raise HTTPException(409, "An original upload is unavailable. Resolve or delete the document before exporting.") from None
        yield {"document_id": doc.id, "filename": doc.name, "base64": b64encode(raw).decode("ascii")}


def _write_rows(output, rows):
    output.write(b"[")
    separator = b""
    for row in rows:
        output.write(separator)
        output.write(dumps(jsonable_encoder(row), ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        separator = b","
    output.write(b"]")


@router.get("/export")
def export_workspace(db: Session = Depends(get_db)):
    # Build a private snapshot one row at a time, so even a large export has
    # bounded server memory and an incomplete backup is never served as success.
    try:
        output = TemporaryFile(mode="w+b")
    except OSError:
        raise HTTPException(507, "Workspace export needs available temporary disk space.") from None
    try:
        db.execute(text("BEGIN"))
        output.write(b'{"format_version":1,"workspace":{')
        for table in TABLES:
            if table in (models.DocumentSource, models.AnalyticsEntry):
                continue
            output.write(dumps(table.__tablename__).encode("ascii") + b":")
            _write_rows(output, _export_rows(db, table))
            output.write(b",")
        output.write(b'"uploads":')
        _write_rows(output, _uploads(db))
        output.write(b"}}")
        length = output.tell()
        output.seek(0)
        db.commit()
    except OSError:
        output.close()
        raise HTTPException(507, "Workspace export needs available temporary disk space.") from None
    except BaseException:
        output.close()
        raise

    return StreamingResponse(
        iter(lambda: output.read(64 * 1024), b""),
        background=BackgroundTask(output.close),
        media_type="application/json",
        headers={"Content-Length": str(length), "Content-Disposition": 'attachment; filename="podcastos-workspace.json"'},
    )


class DeleteConfirmation(BaseModel):
    confirmation: str


@router.delete("")
def clear_workspace(payload: DeleteConfirmation, db: Session = Depends(get_db)):
    if payload.confirmation != "DELETE":
        raise HTTPException(422, "Type DELETE to confirm.")
    db.execute(text("BEGIN IMMEDIATE"))
    paths = [legacy_path(doc) for doc in db.scalars(select(models.Document))]
    try:
        # An inaccessible credential must be reported before clearing the data.
        connection.disconnect()
    except GeminiError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    for path in paths:
        if path is not None:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                raise HTTPException(503, "A legacy upload could not be removed. Close it and retry.") from None
    for table in TABLES:
        db.execute(delete(table))
    db.add(models.KnowledgeBase(name="Workspace documents"))
    db.commit()
    return {"status": "deleted"}
