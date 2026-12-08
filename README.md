# PodcastOS — The Cutting Room

**"Good conversations deserve a second life."**

PodcastOS is an episode-centric AI-assisted production workspace for podcast creators, YouTubers, and content teams. It moves an episode from guest research and interview planning to transcript cutting, conversation search, multi-format repurposing, and sponsor outreach—without fabricating transcripts, timestamps, or viral predictions.

Made for curious creators, by SiddSynth.

---

## Core Workspace Architecture

1. **Studio (`/`)** — Creator home answering *"What am I working on next?"* with active episode sessions, saved clip shortlists, recent guest research, and quick start flows (new guest, transcript import, YouTube URL, or one-click curated demo).
2. **Prepare (`/prepare`, compatible with `/research`)** — The Interview Wall: gathers available public sources (Tavily when configured, Wikipedia API, and safe URL scraping), separates verified background from AI-suggested themes and discussion angles, and pairs a 50-question bank across 10 categories with a compact, reorderable, editable Interview Shortlist.
3. **Cutting Room (`/cutting-room`, compatible with `/shorts` & `/rajgpt`)** — The signature 4-region workspace:
   - **Left:** Candidate clip moments ranked by transparent heuristic editorial criteria (`Strong opening`, `Standalone clarity`, `Emotional intensity`, `Novelty`, `Discussion potential`, `Context required`), with manual rank override and shortlisting.
   - **Center:** Embedded YouTube IFrame Player API with connected Play/Pause and timestamp seeking when a YouTube video ID is available, or a clearly labelled Transcript Storyboard preview when no video file is attached.
   - **Right:** Synchronized transcript turns, ChromaDB conversation search (**PodcastGPT**), editable clip boundary trimming (`Recalculate`), editing/B-roll notes, and shortlist exports (Markdown, JSON, and valid `.srt` subtitles only when genuine timestamps exist).
   - **Bottom:** Proportional interactive Episode Transcript Timeline for timed transcripts, or an ordered passage strip for untimed plain text.
4. **Repurpose (`/repurpose`, compatible with `/content`)** — Transforms transcript passages or shortlisted clips into editable drafts across LinkedIn posts, social threads, newsletters, carousel outlines, and short captions using descriptive editorial styles (`Conversational`, `Analytical`, `Story-driven`, `Punchy`, `Educational`), keeping original transcript text separate from editorial drafts.
5. **Partnerships (`/partnerships`, compatible with `/sponsors`)** — Distinguishes retrieved brand website facts from qualitative alignment hypotheses, computes transparent CPM/CTR math only when the creator supplies real audience metrics, and generates editable outreach drafts (never auto-sent).
6. **Tools & System:**
   - **Knowledge Base (`/kb`):** Session-isolated document upload (`.txt`, `.md`, `.srt`, `.vtt`, `.csv`, `.pdf`, `.docx`, 10 MB limit) indexed into ChromaDB.
   - **Prompt Library (`/prompts`):** Task-organized, editable, bookmarkable prompt templates.
   - **Analytics (`/analytics`):** Measured run counts, measured latencies, and provider token counts only when returned by live Gemini responses (`Unavailable` otherwise).
   - **Settings (`/settings`):** Live health diagnostics and environment status.

---

## Execution Modes

Every workflow reports its mode explicitly:
- **Live AI Analysis (`live`):** Powered by server-side `GEMINI_API_KEY` (via `google-genai`) and optional `TAVILY_API_KEY`.
- **Local Deterministic (`deterministic`):** Local transcript parser, heuristic editorial scoring, ChromaDB vector retrieval, Wikipedia lookup, and extractive outlines without an LLM key.
- **Curated Demo (`demo`):** One-click fictional demonstration episode (*Ep. 014 — Maya Nair on Field Recording & Designing Quiet Rooms*) and fictional guest/sponsor demos so the workspace can be evaluated without API credentials.

If a live request or YouTube transcript fetch fails, PodcastOS reports the error explicitly instead of silently substituting unrelated sample data.

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend:** FastAPI, Python 3.11+, SQLAlchemy, SQLite (or configurable `DATABASE_URL`)
- **AI & Retrieval:** Google GenAI SDK (`google-genai`), ChromaDB persistent vector store, `youtube-transcript-api`
- **Document & Web Tools:** `pypdf`, `python-docx`, `beautifulsoup4`, SSRF-guarded URL validation

---

## Local Setup

### Prerequisites
- Node.js 20+ (tested on Node 24)
- Python 3.11+ (tested on Python 3.13)

### 1. Backend
```bash
cd Podcast-OS
cp backend/.env.example backend/.env
python -m pip install -r backend/requirements.txt
uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend
```bash
cd Podcast-OS/frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://127.0.0.1:3000`. All frontend requests route through the server-side Next.js proxy `/api/backend/*` to `BACKEND_API_URL` (`http://127.0.0.1:8000` by default in development).

---

## Deployment Guide

Vercel serverless functions are designed for the Next.js frontend and cannot reliably host persistent Python ChromaDB + SQLite volumes. Deploy as two connected services:

1. **Python Backend (Render / Railway / Fly.io / Docker):**
   - Build from `backend/Dockerfile` or run `uvicorn backend.app.main:app --host 0.0.0.0 --port 8000` from repo root.
   - Attach persistent disk storage mounted for `./database` and `./chroma`.
   - Set environment variables:
     - `APP_ENV=production`
     - `ALLOWED_ORIGINS=https://your-vercel-app.vercel.app`
     - `GEMINI_API_KEY=...` (optional, server-side only)
     - `TAVILY_API_KEY=...` (optional, server-side only)
     - `ALLOW_RUNTIME_SETTINGS_WRITE=false`
2. **Next.js Frontend (Vercel):**
   - Root directory: `frontend`
   - Set server-side environment variable `BACKEND_API_URL=https://your-fastapi-service.onrender.com` (do **not** put `GEMINI_API_KEY` or `TAVILY_API_KEY` on Vercel).
   - If `BACKEND_API_URL` is unset on Vercel, `/api/health` cleanly reports demo-only mode and the client-side **Curated Demo** remains interactive.

---

## Verification & Tests

- **Backend API & Security Tests:**
  ```bash
  python -m pytest tests/test_backend_api.py -v
  ```
- **Frontend Production Build:**
  ```bash
  cd frontend && npm run build
  ```
- **End-to-End Browser Verification (requires backend + frontend running):**
  ```bash
  node tests/verify_suite.js
  ```

---

## Known Technical Limitations

- **No In-Browser Video/Audio Rendering:** PodcastOS exports verified cut timestamps, editing notes, JSON packages, and `.srt` files for external editors (Premiere Pro, DaVinci Resolve, CapCut); it does not render or cut media files directly.
- **YouTube Caption Dependency:** YouTube analysis requires accessible caption tracks on the video. Videos with disabled captions or region/bot blocks cannot be analyzed for spoken timestamps; creators can paste a transcript or run clearly labelled metadata topic brainstorming instead.
- **Heuristic & Similarity Limits:** Clip scores are deterministic structural heuristics, not view/retention forecasts. ChromaDB similarity scores measure vector proximity, not factual accuracy.
- **Session Isolation Without Accounts:** User accounts are not enforced; uploaded Knowledge Base documents and episode sessions are scoped by browser `X-Session-Id` header.

---

## License

MIT License
