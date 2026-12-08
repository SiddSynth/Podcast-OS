import requests
from typing import Dict, Any, List, Optional
from backend.app.tools.search import WebSearchTool
from backend.app.tools.scraper import WebScrapeTool
from backend.app.agents.sample_episodes import SAMPLE_GUEST_DOSSIER_MAYA


class DossierEngine:
    """Factual source gatherer & deterministic question planner.

    Never fabricates achievements, funding history, quotes, controversies,
    or recent news for real individuals.
    """

    def __init__(self):
        self.headers = {"User-Agent": "PodcastOS/2.1 (editorial-research)"}
        self.search_tool = WebSearchTool()
        self.scraper = WebScrapeTool()

    def get_demo_dossier(self) -> Dict[str, Any]:
        return dict(SAMPLE_GUEST_DOSSIER_MAYA)

    def gather_sources(
        self,
        name: str,
        company: Optional[str] = None,
        website: Optional[str] = None,
    ) -> Dict[str, Any]:
        query = f"{name} {company or ''}".strip()
        search_results, provider = self.search_tool.search_with_status(query, num_results=5)
        wiki_summary = self.fetch_wikipedia_summary(query)

        sources: List[Dict[str, Any]] = []
        seen_urls = set()

        if wiki_summary and wiki_summary.get("url"):
            seen_urls.add(wiki_summary["url"])
            sources.append(
                {
                    "title": f"Wikipedia: {wiki_summary.get('title', name)}",
                    "url": wiki_summary["url"],
                    "snippet": wiki_summary.get("extract", ""),
                    "provider": "wikipedia",
                }
            )

        for item in search_results:
            url = item.get("link", "")
            if url and url not in seen_urls:
                seen_urls.add(url)
                sources.append(
                    {
                        "title": item.get("title", "Source"),
                        "url": url,
                        "snippet": item.get("snippet", ""),
                        "provider": item.get("provider", provider),
                    }
                )

        website_scrape = None
        if website:
            scrape_res = self.scraper.scrape_with_meta(website)
            if scrape_res.get("ok") and scrape_res.get("text"):
                website_scrape = scrape_res
                if scrape_res["url"] not in seen_urls:
                    seen_urls.add(scrape_res["url"])
                    sources.append(
                        {
                            "title": scrape_res.get("title") or f"Guest Website ({scrape_res['url']})",
                            "url": scrape_res["url"],
                            "snippet": scrape_res["text"][:450],
                            "provider": "website_scrape",
                        }
                    )

        return {
            "provider": provider if sources else "none",
            "wiki_summary": wiki_summary,
            "website_scrape": website_scrape,
            "sources": sources,
        }

    def fetch_wikipedia_summary(self, query: str) -> Dict[str, Any]:
        try:
            r = requests.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": query,
                    "format": "json",
                },
                headers=self.headers,
                timeout=5,
            )
            if r.status_code == 200:
                results = r.json().get("query", {}).get("search", [])
                if results:
                    title = results[0]["title"]
                    r2 = requests.get(
                        f"https://en.wikipedia.org/api/rest_v1/page/summary/{requests.utils.quote(title)}",
                        headers=self.headers,
                        timeout=5,
                    )
                    if r2.status_code == 200:
                        s = r2.json()
                        return {
                            "title": s.get("title", title),
                            "description": s.get("description", ""),
                            "extract": s.get("extract", ""),
                            "url": s.get("content_urls", {}).get("desktop", {}).get("page", ""),
                        }
        except Exception as exc:
            print(f"Wikipedia fetch error for {query}: {exc}")
        return {}

    def build_deterministic_dossier(
        self,
        name: str,
        company: Optional[str],
        gathered: Dict[str, Any],
    ) -> Dict[str, Any]:
        sources = gathered.get("sources", [])
        wiki = gathered.get("wiki_summary") or {}
        website_scrape = gathered.get("website_scrape")

        if not sources:
            return {
                "guest_name": name,
                "company": company or "",
                "execution_mode": "deterministic",
                "status": "insufficient_sources",
                "is_sample": False,
                "notice": (
                    f"No public sources were retrieved for '{name}' (Wikipedia returned no match and Tavily web search is not configured). "
                    "PodcastOS will not invent a biography for a real person."
                ),
                "summary": "",
                "verified_background": [],
                "career_timeline": [],
                "themes": [],
                "discussion_angles": [],
                "sources": [],
                "podcast_brief": "",
                "questions": self._build_50_question_framework(name, company),
            }

        extract = wiki.get("extract") or ""
        desc = wiki.get("description") or ""
        verified_background: List[Dict[str, Any]] = []

        if desc:
            verified_background.append(
                {
                    "fact": f"Identified profile description: {desc}.",
                    "source_label": f"Wikipedia ({wiki.get('title', name)})",
                    "source_url": wiki.get("url") or None,
                    "verified": True,
                }
            )
        if extract:
            sentences = [s.strip() for s in extract.split(". ") if len(s.strip()) > 20]
            for sent in sentences[:3]:
                verified_background.append(
                    {
                        "fact": sent if sent.endswith(".") else sent + ".",
                        "source_label": f"Wikipedia ({wiki.get('title', name)})",
                        "source_url": wiki.get("url") or None,
                        "verified": True,
                    }
                )
        for src in sources:
            if src.get("provider") in {"tavily", "website_scrape"} and src.get("snippet"):
                verified_background.append(
                    {
                        "fact": src["snippet"][:300].strip(),
                        "source_label": src.get("title", "External source"),
                        "source_url": src.get("url") or None,
                        "verified": True,
                    }
                )

        summary_text = extract or (website_scrape["text"][:500] if website_scrape else sources[0].get("snippet", ""))
        themes = self._infer_themes_from_text(f"{desc} {summary_text} {company or ''}")

        return {
            "guest_name": name,
            "company": company or desc or "",
            "execution_mode": "deterministic",
            "status": "completed",
            "is_sample": False,
            "notice": (
                "Factual background below is drawn directly from the linked public sources. "
                "Interview angles and the 50-question bank are template-assisted editorial prompts (no LLM configured)."
            ),
            "summary": summary_text,
            "verified_background": verified_background,
            "career_timeline": [],  # Never invented without explicit source dates
            "themes": themes,
            "discussion_angles": [
                f"Ask {name} to trace the turning point that shaped their current work{f' at {company}' if company else ''}.",
                "Probe practical trade-offs and constraints rather than headline outcomes.",
                "Contrast common misconceptions in their field with lived operational reality.",
            ],
            "sources": sources,
            "podcast_brief": (
                f"Suggested preparation focus (template-assisted): Ground opening questions in the retrieved sources for {name}, "
                "confirm factual milestones in pre-interview check-in, and allocate time for contrarian follow-ups."
            ),
            "questions": self._build_50_question_framework(name, company),
        }

    def _infer_themes_from_text(self, corpus: str) -> List[str]:
        low = corpus.lower()
        themes = []
        mapping = [
            (["founder", "startup", "company", "business", "ceo"], "Company building & operational trade-offs"),
            (["ai", "software", "engineer", "tech", "compute"], "Technical architecture & product execution"),
            (["policy", "minister", "government", "public"], "Public policy & institutional decision-making"),
            (["film", "music", "author", "design", "creator", "podcast"], "Creative craft & audience connection"),
            (["research", "science", "climate", "energy", "health"], "Research translation & long-horizon bets"),
        ]
        for keys, label in mapping:
            if any(k in low for k in keys):
                themes.append(label)
        if not themes:
            themes = [
                "Origin story & formative decisions",
                "Craft, execution, and failure modes",
                "What the industry gets wrong",
            ]
        return themes

    def _build_50_question_framework(self, name: str, company: Optional[str]) -> List[Dict[str, Any]]:
        org_phrase = f" at {company}" if company else ""
        return [
            {
                "category": "Ice Breakers",
                "questions": [
                    f"What part of your current work{org_phrase} still surprises people when they watch you do it up close?",
                    "What non-work obsession quietly shapes how you think about your main craft?",
                    "What is the most persistent misconception about your day-to-day routine?",
                    "Which early habit from before anyone knew your name do you refuse to give up?",
                    f"What question do interviewers skip when talking to {name} that you actually enjoy answering?",
                ],
            },
            {
                "category": "Origins & Turning Points",
                "questions": [
                    "Take us back to the decision that felt riskiest before there was any validation.",
                    "Who challenged your assumptions early on in a way that changed your trajectory?",
                    "What skill did you have to learn slowly through repeated mistakes?",
                    "When did you realize your original plan wouldn't survive contact with reality?",
                    "What early failure turned out to be useful preparation for what came later?",
                ],
            },
            {
                "category": "Craft & Strategy",
                "questions": [
                    f"What separates good execution from great execution in your work{org_phrase}?",
                    "How do you decide what to say no to when everything looks urgent?",
                    "Which metric or signal do you trust that outsiders rarely notice?",
                    "How do you tell the difference between a durable shift and short-lived hype?",
                    "What unglamorous constraint drives most of your quality?",
                ],
            },
            {
                "category": "Building & Resourcefulness",
                "questions": [
                    "When resources were tightest, what workaround worked better than throwing money at the problem?",
                    "What is the most common mistake newcomers make in their first twelve months?",
                    "How do you test whether an idea solves a real problem before overbuilding it?",
                    "What shortcut did you try once that created twice as much rework later?",
                    "How do you keep speed high without letting quality quietly erode?",
                ],
            },
            {
                "category": "Leadership & Teams",
                "questions": [
                    "What quality do you look for in collaborators that rarely shows up on a resume?",
                    "How do you give direct critique without shutting down candor?",
                    "When you disagree strongly with a teammate, what happens next?",
                    "How has your own management style had to change as the stakes grew?",
                    "What cultural norm have you deliberately protected as your work scaled?",
                ],
            },
            {
                "category": "Tools, Tech & AI",
                "questions": [
                    "Which modern tools genuinely save you hours versus adding cognitive clutter?",
                    "Where does human judgment remain irreplaceable in your domain right now?",
                    "What workflow in your field is overdue for a complete rethink?",
                    "How do you protect deep focus from constant notifications and reactive work?",
                    "What technical constraint do you wish more outsiders understood?",
                ],
            },
            {
                "category": "Audience & Communication",
                "questions": [
                    "How do you explain complex nuance without talking down to listeners?",
                    "What changed how you communicate ideas in public?",
                    "When has a candid public conversation opened a door you didn't expect?",
                    "How do you decide which debates are worth entering and which to ignore?",
                    "What piece of feedback from a listener or user stuck with you?",
                ],
            },
            {
                "category": "Rapid Fire",
                "questions": [
                    "First-principles rebuild or incremental polish?",
                    "Quiet deep work or live brainstorming?",
                    "One book or essay you recommend most often?",
                    "Morning clarity or late-night momentum?",
                    "One piece of conventional advice you'd retire tomorrow?",
                ],
            },
            {
                "category": "Values & Reflection",
                "questions": [
                    "What trade-off did your ambition require that nobody warned you about?",
                    "How has your definition of meaningful work evolved over the last five years?",
                    "When did you last change your mind on a belief you defended publicly?",
                    "What keeps you curious when you already know the playbook?",
                    "What do you hope the people closest to your work say about how it felt to build with you?",
                ],
            },
            {
                "category": "Contrarian & Deep Probes",
                "questions": [
                    "What widely celebrated best practice in your field do you think is counterproductive?",
                    "What uncomfortable truth do peers discuss privately but rarely say on record?",
                    "Where do incentives in your industry push smart people toward the wrong work?",
                    "What would break first if your current approach had to operate at 10x scale?",
                    "If you were starting from zero today with no network, what would your first week look like?",
                ],
            },
        ]
