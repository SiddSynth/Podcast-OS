# PodcastOS 🎙️

Podcast OS is a prototype for podcast production workflows, including guest research, transcript search, clip discovery, and sponsor outreach.

## Walk through a producer workflow

1. Start the app using the local setup below. Leave the Gemini key empty to explore with mock responses.
2. Open PodcastGPT and inspect how an answer presents a quote and timestamp. Then open Shorts Finder to see how a candidate clip is presented.
3. Use a transcript you have permission to process when trying the live workflow. Treat the clip score as a ranking heuristic.

[Watch the recorded walkthrough](./Screen%20Recording%202026-07-20%20175011.mp4)

---

## 🛠️ Tech Stack

- **Frontend:** Next.js (App Router), React, Tailwind CSS (v4), Framer Motion, TypeScript
- **Backend:** FastAPI, Python, Pydantic, SQLAlchemy
- **AI / LLM Orchestration:** Google Gemini API, LangChain
- **Vector Database:** ChromaDB
- **SQL Database:** SQLite (Development) / PostgreSQL (Production)
- **Authentication:** Clerk / Auth.js

---

## 🏗️ System Architecture

```mermaid
graph TD
    User[Media Producer UI] -->|Next.js App Router| Frontend[Frontend on Port 3000]
    Frontend -->|REST APIs| Backend[FastAPI Server on Port 8000]
    
    subgraph Agent Layer
        Backend --> GResearcher[Guest Research Agent]
        Backend --> PGPT[PodcastGPT Search Agent]
        Backend --> SReplacer[Shorts Finder Agent]
        Backend --> CRepurposer[Content Repurposer Agent]
        Backend --> SOutreach[Sponsor Outreach Agent]
    end

    subgraph Tools Layer
        GResearcher --> ToolsManager[Tools Manager]
        ToolsManager -->|Web Search| TavilyTool[Tavily Search API]
        ToolsManager -->|Scraping| ScraperTool[Web Scraper]
        ToolsManager -->|File Extract| ReaderTool[Document Reader]
    end

    subgraph Data Store Layer
        PGPT -->|Vector Retrieval| VectorStore[ChromaDB Store]
        Backend -->|Persistent Data| RelationalDB[(SQLite / PostgreSQL)]
    end
```

---

## ✨ Features (Phases Breakdown)

### Phase 1: MVP
1. **Guest Research Agent:** Automates bio synthesis, career timelines, financial records, industry competitors, and drafts **50 categorized interview questions** (Icebreakers, Contrarian, Future, business, etc.).
2. **PodcastGPT:** Semantic transcript query tool powered by ChromaDB. Search transcripts using natural queries (e.g., *"What did Nikhil Kamath say about option trading?"*) and get back exact quotes, timestamps, and confidence scores.
3. **Viral Shorts Finder:** Analyzes transcripts or video contexts to identify high-retention hooks, predicted viral scores, vertical subtitles, and writes copywriting hooks for TikTok, YouTube Shorts, and Reels.
4. **Knowledge Base:** Upload console supporting PDF, DOCX, TXT, CSV, and Markdown. Automatic extraction, chunking, and embedding.
5. **Dashboard:** Unified command console featuring usage metrics, token parameters, estimated API cost trackers, and recent activity logs.

### Phase 2: Engagement & Partnerships
1. **Content Repurposer:** Repurposes raw transcript segments into LinkedIn posts (with custom tone styles: Naval, Alex Hormozi, Raj Shamani, Justin Welsh), Twitter threads, carousels, and newsletters.
2. **Sponsor Outreach:** Scrapes sponsor websites, maps consumer demographics, and writes personalized pitch emails, proposal outlines, and ROI briefs.
3. **Prompt Library:** A repository of advanced prompt templates categorized for content strategy, marketing, and sales. Bookmark and favorite templates.

### Phase 3: Advanced Automation (Roadmap)
1. **AI Producer:** Lifecycle manager orchestrating pre-production briefs, scripting, and multi-channel publication scheduling.
2. **Guest Comparison:** Cross-analyzes opinions, business methodologies, and philosophies of multiple guests.
3. **AI Workflow Builder:** Drag-and-drop workflow visualizer.

---

## ⚙️ Installation & Setup

### Prerequisites
- Node.js (v20+ or v24+)
- Python (3.10+)
- npm

### 1. Backend Setup
From the repository root, install dependencies and start the backend:
```bash
# Set up Python virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: .\venv\Scripts\activate

# Install requirements
python -m pip install -r backend/requirements.txt

# Start local server
python -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000
```
*Note: The SQLite database initializes and pre-seeds itself on startup.*

### 2. Frontend Setup
Navigate to the `frontend/` directory:
```bash
# Install dependencies
npm install

# Start Next.js dev server
npm run dev
```

### 3. Environment Variables
For the repository-root command above, place `.env` in the repository root. Start the server from that same directory.
```env
GEMINI_API_KEY=your_gemini_api_key  # Optional: Defaults to high-fidelity mock Demo Mode
DATABASE_URL=sqlite:///./database/podcast_os.db
```

---

## 🔒 Demo Mode & Live Mode

PodcastOS features a **Dual-Mode** execution engine. 
- **Demo Mode (Default):** If `GEMINI_API_KEY` is not present, all agents trigger realistic, highly-detailed mock responses. No API keys are required for offline testing.
- **Live Mode:** Configure a Gemini key to exercise live model-backed workflows. External search also depends on the provider configuration.

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.
