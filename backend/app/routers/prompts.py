from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from backend.app.database import get_db
from backend.app import models, schemas

router = APIRouter(prefix="/prompts", tags=["Prompt Library"])


@router.get("", response_model=List[schemas.PromptResponse])
def get_prompts(
    category: Optional[str] = None,
    favorite_only: Optional[bool] = False,
    db: Session = Depends(get_db),
):
    query = db.query(models.Prompt)
    if category and category != "All":
        query = query.filter(models.Prompt.category == category)
    if favorite_only:
        query = query.filter(models.Prompt.is_favorite == True)
    return query.order_by(models.Prompt.is_favorite.desc(), models.Prompt.title.asc()).all()


@router.post("", response_model=schemas.PromptResponse)
def create_prompt(payload: schemas.PromptCreate, db: Session = Depends(get_db)):
    if not all(value.strip() for value in (payload.title, payload.prompt_text, payload.category)):
        raise HTTPException(422, "Title, text and category are required.")
    prompt = models.Prompt(
        title=payload.title.strip(),
        prompt_text=payload.prompt_text.strip(),
        category=payload.category.strip(),
        tags=payload.tags or "",
        is_favorite=bool(payload.is_favorite),
    )
    db.add(prompt)
    db.commit()
    db.refresh(prompt)
    return prompt


@router.put("/{prompt_id}", response_model=schemas.PromptResponse)
def update_prompt(prompt_id: int, payload: schemas.PromptUpdate, db: Session = Depends(get_db)):
    prompt = db.query(models.Prompt).filter(models.Prompt.id == prompt_id).first()
    if not prompt:
        raise HTTPException(status_code=404, detail="Prompt not found")
    data = payload.model_dump(exclude_unset=True)
    for key in ("title", "prompt_text", "category"):
        if key in data and not (data[key] or "").strip():
            raise HTTPException(422, "Title, text and category must contain text.")
    for k, v in data.items():
        setattr(prompt, k, v)
    db.commit()
    db.refresh(prompt)
    return prompt


@router.put("/{prompt_id}/favorite", response_model=schemas.PromptResponse)
def toggle_favorite_prompt(prompt_id: int, db: Session = Depends(get_db)):
    prompt = db.query(models.Prompt).filter(models.Prompt.id == prompt_id).first()
    if not prompt:
        raise HTTPException(status_code=404, detail="Prompt not found")
    prompt.is_favorite = not prompt.is_favorite
    db.commit()
    db.refresh(prompt)
    return prompt


@router.delete("/{prompt_id}")
def delete_prompt(prompt_id: int, db: Session = Depends(get_db)):
    prompt = db.query(models.Prompt).filter(models.Prompt.id == prompt_id).first()
    if not prompt:
        raise HTTPException(status_code=404, detail="Prompt not found")
    db.delete(prompt)
    db.commit()
    return {"status": "success", "message": "Prompt deleted."}
