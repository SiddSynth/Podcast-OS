from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from datetime import datetime


# Episode
class EpisodeCreate(BaseModel):
    title: str
    guest_name: Optional[str] = None
    source_type: str = "transcript"
    youtube_url: Optional[str] = None
    raw_transcript: Optional[str] = None
    is_sample: bool = False


class EpisodeUpdate(BaseModel):
    title: Optional[str] = None
    guest_name: Optional[str] = None
    youtube_url: Optional[str] = None
    raw_transcript: Optional[str] = None
    segments_json: Optional[List[Dict[str, Any]]] = None
    has_timestamps: Optional[bool] = None
    research_report_id: Optional[int] = None
    selected_questions_json: Optional[List[Dict[str, Any]]] = None
    clips_json: Optional[List[Dict[str, Any]]] = None
    shortlisted_clips_json: Optional[List[Dict[str, Any]]] = None
    repurposed_drafts_json: Optional[Dict[str, Any]] = None


class EpisodeResponse(BaseModel):
    id: int
    session_id: Optional[str] = None
    title: str
    guest_name: Optional[str] = None
    source_type: str
    youtube_url: Optional[str] = None
    youtube_video_id: Optional[str] = None
    raw_transcript: Optional[str] = None
    segments_json: Optional[List[Dict[str, Any]]] = None
    has_timestamps: bool = False
    research_report_id: Optional[int] = None
    selected_questions_json: Optional[List[Dict[str, Any]]] = None
    clips_json: Optional[List[Dict[str, Any]]] = None
    shortlisted_clips_json: Optional[List[Dict[str, Any]]] = None
    repurposed_drafts_json: Optional[Dict[str, Any]] = None
    is_sample: bool = False
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# Guest
class GuestBase(BaseModel):
    name: str
    company: Optional[str] = None
    website: Optional[str] = None
    linkedin: Optional[str] = None
    twitter: Optional[str] = None


class GuestResponse(GuestBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


class ResearchReportResponse(BaseModel):
    id: int
    guest_id: int
    summary: Optional[str] = None
    career_timeline: Optional[List[Dict[str, Any]]] = None
    funding_investments: Optional[List[Dict[str, Any]]] = None
    analysis_raw: Optional[Dict[str, Any]] = None
    questions_generated: Optional[List[Dict[str, Any]]] = None
    sources: Optional[List[Dict[str, Any]]] = None
    execution_mode: str = "deterministic"
    status: str
    path: Optional[str] = None
    created_at: datetime
    guest: Optional[GuestResponse] = None

    class Config:
        from_attributes = True


# Knowledge Base
class KnowledgeBaseCreate(BaseModel):
    name: str
    description: Optional[str] = None


class DocumentResponse(BaseModel):
    id: int
    kb_id: int
    session_id: Optional[str] = None
    name: str
    file_type: str
    file_size: int
    chunk_count: int
    status: str
    error_message: Optional[str] = None
    is_sample: bool = False
    created_at: datetime

    class Config:
        from_attributes = True


class KnowledgeBaseResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    created_at: datetime
    documents: List[DocumentResponse] = []

    class Config:
        from_attributes = True


# Prompt
class PromptCreate(BaseModel):
    title: str
    prompt_text: str
    category: str
    tags: Optional[str] = ""
    is_favorite: Optional[bool] = False


class PromptUpdate(BaseModel):
    title: Optional[str] = None
    prompt_text: Optional[str] = None
    category: Optional[str] = None
    tags: Optional[str] = None
    is_favorite: Optional[bool] = None


class PromptResponse(PromptCreate):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


# Analytics
class AnalyticsSummary(BaseModel):
    total_episodes: int
    total_research: int
    total_documents: int
    total_indexed_chunks: int
    measured_runs: int
    token_usage: Optional[int] = None
    token_usage_measured: bool = False
    estimated_api_cost: Optional[float] = None
    avg_latency_ms: Optional[float] = None
    most_searched_guests: List[Dict[str, Any]]
    top_queries: List[Dict[str, Any]]
    mode_breakdown: Dict[str, int]


# Setting
class SettingCreate(BaseModel):
    key: str
    value: str


# AI Agent Specific Inputs
class GuestResearchInput(BaseModel):
    name: str
    company: Optional[str] = None
    website: Optional[str] = None
    linkedin: Optional[str] = None
    twitter: Optional[str] = None
    use_demo: bool = False


class PodcastGPTInput(BaseModel):
    query: str
    episode_id: Optional[int] = None
    episode_title: Optional[str] = None
    use_demo: bool = False


class PodcastGPTIndexInput(BaseModel):
    episode_name: str
    guest_name: Optional[str] = None
    transcript_text: str
    source_link: Optional[str] = None


class ShortsFinderInput(BaseModel):
    transcript_text: Optional[str] = None
    youtube_url: Optional[str] = None
    episode_title: Optional[str] = None
    use_demo: bool = False


class ShortsRecalculateInput(BaseModel):
    transcript_text: str
    start_sec: Optional[float] = None
    end_sec: Optional[float] = None
    custom_excerpt: Optional[str] = None
    clip_title: Optional[str] = None


class ContentRepurposerInput(BaseModel):
    transcript_text: str
    tone: str = "Conversational"
    cta: Optional[str] = None
    source_episode: Optional[str] = None
    use_demo: bool = False


class AudienceMetricsInput(BaseModel):
    monthly_downloads: Optional[int] = None
    target_cpm: Optional[float] = None
    estimated_ctr_percent: Optional[float] = None
    audience_notes: Optional[str] = None


class SponsorOutreachInput(BaseModel):
    brand_name: str
    brand_website: Optional[str] = None
    campaign_goal: Optional[str] = None
    target_guest: Optional[str] = None
    audience_metrics: Optional[AudienceMetricsInput] = None
    use_demo: bool = False
