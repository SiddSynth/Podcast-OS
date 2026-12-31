import re
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from backend.app import models, schemas
from backend.app.agents.transcript_parser import MAX_TRANSCRIPT_CHARS, parse_transcript
from backend.app.config import settings
from backend.app.database import get_db
from backend.app.tools.document_reader import DocumentReaderTool

router = APIRouter(prefix="/kb", tags=["Knowledge Base"])
reader = DocumentReaderTool()
ALLOWED_EXTENSIONS = {"txt", "md", "markdown", "srt", "vtt", "csv", "pdf", "docx"}


def legacy_path(document: models.Document) -> Path | None:
    path = document.path
    if not path:
        return None
    root = Path(settings.UPLOADS_DIRECTORY)
    legacy = (root / Path(path).name).resolve()
    if legacy.parent != root:
        raise HTTPException(409, "The legacy upload path is outside the workspace.")
    return legacy


def extract_content(raw: bytes, extension: str) -> str:
    source = BytesIO(raw)
    if extension == "pdf":
        content = reader.read_pdf(source)
    elif extension == "docx":
        with ZipFile(source) as archive:
            if sum(item.file_size for item in archive.infolist()) > 40 * 1024 * 1024:
                raise ValueError("Expanded DOCX is too large.")
        source.seek(0)
        content = reader.read_docx(source)
    else:
        content = raw.decode("utf-8-sig").strip()
    if not content or len(content) > MAX_TRANSCRIPT_CHARS or "\x00" in content:
        raise ValueError("Invalid or oversized text.")
    return content


def document_source(document, db):
    stored = db.get(models.DocumentSource, document.id)
    if stored is not None:
        return stored.raw_bytes, stored.extracted_text
    path = legacy_path(document)
    if path is None:
        raise ValueError("Missing original upload.")
    with path.open("rb") as stream:
        raw = stream.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(raw) > settings.MAX_UPLOAD_BYTES:
        raise ValueError("Legacy upload exceeds the file size limit.")
    return raw, extract_content(raw, document.file_type)


@router.get("/formats")
def supported_formats():
    return {
        "supported_extensions": sorted(ALLOWED_EXTENSIONS),
        "max_file_size_bytes": settings.MAX_UPLOAD_BYTES,
        "max_file_size_mb": settings.MAX_UPLOAD_BYTES / (1024 * 1024),
    }


@router.get("", response_model=list[schemas.KnowledgeBaseResponse])
def list_knowledge_bases(db: Session = Depends(get_db)):
    return db.query(models.KnowledgeBase).order_by(models.KnowledgeBase.id).all()


@router.post("", response_model=schemas.KnowledgeBaseResponse)
def create_knowledge_base(payload: schemas.KnowledgeBaseCreate, db: Session = Depends(get_db)):
    if not payload.name.strip():
        raise HTTPException(422, "Enter a name for the knowledge base.")
    kb = models.KnowledgeBase(name=payload.name.strip(), description=payload.description)
    db.add(kb)
    db.commit()
    db.refresh(kb)
    return kb


@router.post("/{kb_id}/upload", response_model=schemas.DocumentResponse)
def upload_document(kb_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    if db.get(models.KnowledgeBase, kb_id) is None:
        raise HTTPException(404, "Knowledge base not found.")
    safe_name = re.sub(r"[\x00-\x1f]", "_", Path((file.filename or "").replace("\\", "/")).name)
    extension = safe_name.rpartition(".")[-1].lower()
    if extension not in ALLOWED_EXTENSIONS or len(safe_name) > 200:
        raise HTTPException(400, "Choose a supported file type with a short filename.")
    raw = file.file.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(raw) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "This upload exceeds the workspace file limit.")
    try:
        content = extract_content(raw, extension)
        chunks = parse_transcript(content)["segments"]
        if not chunks:
            raise ValueError("No passages.")
    except Exception:
        raise HTTPException(422, "Could not read text from the upload. Check the file or export as UTF-8 TXT.") from None
    doc = models.Document(
        kb_id=kb_id, name=safe_name, file_type=extension, file_size=len(raw),
        chunk_count=len(chunks), path="", status="processed", is_sample=False,
    )
    db.add(doc)
    db.flush()
    db.add(models.DocumentSource(document_id=doc.id, raw_bytes=raw, extracted_text=content))
    db.commit()
    return doc


@router.get("/document/{doc_id}/preview")
def preview_document(doc_id: int, db: Session = Depends(get_db)):
    document = db.get(models.Document, doc_id)
    if document is None:
        raise HTTPException(404, "Document not found.")
    try:
        _, content = document_source(document, db)
    except (OSError, ValueError):
        raise HTTPException(422, "The uploaded text is unavailable. Verify the legacy files or reimport.") from None
    return {"id": document.id, "name": document.name, "status": "processed", "preview": content[:12000]}


@router.delete("/document/{doc_id}")
def delete_document(doc_id: int, db: Session = Depends(get_db)):
    document = db.get(models.Document, doc_id)
    if document is None:
        raise HTTPException(404, "Document not found.")
    path = legacy_path(document)
    if path is not None:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            raise HTTPException(503, "The original file could not be removed. Close the file and retry.") from None
    db.delete(document)
    db.commit()
    return {"status": "deleted"}
