import os
import re
import time
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Header
from sqlalchemy.orm import Session
from backend.app.config import settings
from backend.app.database import get_db
from backend.app import models, schemas
from backend.app.tools.document_reader import DocumentReaderTool
from backend.app.routers.podcastgpt import get_podcastgpt_agent

router = APIRouter(prefix="/kb", tags=["Knowledge Base"])
reader_tool = DocumentReaderTool()

ALLOWED_EXTENSIONS = {"txt", "md", "markdown", "srt", "vtt", "csv", "pdf", "docx"}


def _safe_filename(original: str) -> str:
    base = os.path.basename(original or "upload.txt")
    return re.sub(r"[^A-Za-z0-9._-]", "_", base)[:100]


@router.get("/formats")
def supported_formats():
    return {
        "supported_extensions": sorted(ALLOWED_EXTENSIONS),
        "max_file_size_bytes": settings.MAX_UPLOAD_BYTES,
        "max_file_size_mb": round(settings.MAX_UPLOAD_BYTES / (1024 * 1024), 1),
    }


@router.get("", response_model=List[schemas.KnowledgeBaseResponse])
def list_knowledge_bases(
    x_session_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    kbs = db.query(models.KnowledgeBase).all()
    filtered = []
    for kb in kbs:
        # Isolate user uploads by session_id; only expose sample docs or matching session docs
        docs = [
            d
            for d in kb.documents
            if d.is_sample or (x_session_id and d.session_id == x_session_id)
        ]
        filtered.append(
            schemas.KnowledgeBaseResponse(
                id=kb.id,
                name=kb.name,
                description=kb.description,
                created_at=kb.created_at,
                documents=[schemas.DocumentResponse.model_validate(d) for d in docs],
            )
        )
    return filtered


@router.post("", response_model=schemas.KnowledgeBaseResponse)
def create_knowledge_base(payload: schemas.KnowledgeBaseCreate, db: Session = Depends(get_db)):
    kb = models.KnowledgeBase(name=payload.name.strip(), description=payload.description)
    db.add(kb)
    db.commit()
    db.refresh(kb)
    return kb


@router.post("/{kb_id}/upload", response_model=schemas.DocumentResponse)
async def upload_document(
    kb_id: int,
    file: UploadFile = File(...),
    x_session_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    agent=Depends(get_podcastgpt_agent),
):
    start_time = time.time()
    kb = db.query(models.KnowledgeBase).filter(models.KnowledgeBase.id == kb_id).first()
    if not kb:
        raise HTTPException(status_code=404, detail="Knowledge base not found")

    if not x_session_id:
        raise HTTPException(status_code=400, detail="Session ID header (X-Session-Id) is required for document isolation.")

    safe_name = _safe_filename(file.filename or "document.txt")
    ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '.{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}.",
        )

    raw_bytes = await file.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    os.makedirs(settings.UPLOADS_DIRECTORY, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex[:10]}_{safe_name}"
    file_path = os.path.join(settings.UPLOADS_DIRECTORY, stored_name)
    with open(file_path, "wb") as f:
        f.write(raw_bytes)

    content = ""
    error_message = None
    chunk_count = 0
    status = "processed"

    try:
        if ext == "pdf":
            content = reader_tool.read_pdf(file_path)
        elif ext == "docx":
            content = reader_tool.read_docx(file_path)
        elif ext == "csv":
            content = reader_tool.read_csv(file_path)
        else:
            content = reader_tool.read_text(file_path)

        chunk_count = agent.add_transcript(
            name=stored_name,
            transcript_text=content,
            guest="Uploaded Document",
            episode_name=safe_name,
            is_sample=False,
            session_id=x_session_id,
        )
        if chunk_count == 0:
            status = "error"
            error_message = "No indexable text chunks could be extracted."
    except Exception as exc:
        status = "error"
        error_message = str(exc)

    doc = models.Document(
        kb_id=kb.id,
        session_id=x_session_id,
        name=safe_name,
        file_type=ext,
        file_size=len(raw_bytes),
        chunk_count=chunk_count,
        path=file_path,
        status=status,
        error_message=error_message,
        is_sample=False,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    latency = round((time.time() - start_time) * 1000, 2)
    db.add(
        models.AnalyticsEntry(
            module_name="Knowledge Base",
            action="Upload Document",
            execution_mode="deterministic",
            latency_ms=latency,
            token_count=None,
            api_cost=None,
            meta_data={"file_type": ext, "status": status, "chunks": chunk_count},
        )
    )
    db.commit()
    return doc


@router.get("/document/{doc_id}/preview")
def preview_document(
    doc_id: int,
    x_session_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not doc.is_sample and doc.session_id != x_session_id:
        raise HTTPException(status_code=403, detail="Document belongs to another workspace session.")

    if doc.status == "error":
        return {"id": doc.id, "name": doc.name, "status": doc.status, "error_message": doc.error_message, "preview": ""}

    text = ""
    if os.path.exists(doc.path):
        try:
            if doc.file_type == "pdf":
                text = reader_tool.read_pdf(doc.path)
            elif doc.file_type == "docx":
                text = reader_tool.read_docx(doc.path)
            elif doc.file_type == "csv":
                text = reader_tool.read_csv(doc.path)
            else:
                text = reader_tool.read_text(doc.path)
        except Exception as exc:
            return {"id": doc.id, "name": doc.name, "status": "error", "error_message": str(exc), "preview": ""}

    return {"id": doc.id, "name": doc.name, "status": doc.status, "preview": text[:12000]}


@router.delete("/document/{doc_id}")
def delete_document(
    doc_id: int,
    x_session_id: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    doc = db.query(models.Document).filter(models.Document.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if not doc.is_sample and doc.session_id != x_session_id:
        raise HTTPException(status_code=403, detail="Cannot delete document from another workspace session.")

    if os.path.exists(doc.path):
        try:
            os.remove(doc.path)
        except Exception:
            pass

    db.delete(doc)
    db.commit()
    return {"status": "success", "message": "Document deleted."}
