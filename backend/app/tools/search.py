import os
import requests
from bs4 import BeautifulSoup
from typing import List, Dict, Any
from backend.app.tools.base import BaseSearchTool
from backend.app.config import settings


class WebSearchTool(BaseSearchTool):
    def __init__(self, api_key: str = None):
        self.api_key = api_key or settings.TAVILY_API_KEY or os.environ.get("TAVILY_API_KEY")

    def search(self, query: str, num_results: int = 5) -> List[Dict[str, Any]]:
        results, _ = self.search_with_status(query, num_results=num_results)
        return results

    def search_with_status(self, query: str, num_results: int = 5) -> tuple[List[Dict[str, Any]], str]:
        """Return (results, source_provider). Never invents fake search links."""
        if self.api_key:
            try:
                response = requests.post(
                    "https://api.tavily.com/search",
                    json={"api_key": self.api_key, "query": query, "max_results": num_results},
                    timeout=8,
                )
                if response.status_code == 200:
                    raw = response.json().get("results", [])
                    results = [
                        {
                            "title": r.get("title", ""),
                            "link": r.get("url", ""),
                            "snippet": r.get("content", ""),
                            "provider": "tavily",
                        }
                        for r in raw
                        if r.get("url")
                    ]
                    return results, "tavily"
            except Exception as exc:
                print(f"Tavily search error: {exc}")

        # Public Wikipedia search (real, verifiable source links)
        wiki_results = self._search_wikipedia(query, num_results=num_results)
        if wiki_results:
            return wiki_results, "wikipedia"

        return [], "none"

    def _search_wikipedia(self, query: str, num_results: int = 4) -> List[Dict[str, Any]]:
        try:
            clean_q = query.strip()
            headers = {"User-Agent": "PodcastOS/2.1 (editorial-research)"}
            r = requests.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": clean_q,
                    "format": "json",
                },
                headers=headers,
                timeout=5,
            )
            if r.status_code == 200:
                search_data = r.json().get("query", {}).get("search", [])
                live_results = []
                for item in search_data[:num_results]:
                    title = item.get("title", "")
                    snippet = BeautifulSoup(item.get("snippet", ""), "html.parser").get_text()
                    link = f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}"
                    live_results.append(
                        {
                            "title": title,
                            "link": link,
                            "snippet": snippet,
                            "provider": "wikipedia",
                        }
                    )
                return live_results
        except Exception as exc:
            print(f"Wikipedia search error: {exc}")
        return []
