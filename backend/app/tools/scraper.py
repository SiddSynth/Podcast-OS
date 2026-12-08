import requests
from bs4 import BeautifulSoup
from typing import Dict, Any
from backend.app.tools.base import BaseScrapeTool
from backend.app.tools.url_safety import validate_public_url, sanitize_untrusted_text

MAX_RESPONSE_BYTES = 1_000_000  # 1 MB limit


class WebScrapeTool(BaseScrapeTool):
    def scrape_with_meta(self, url: str) -> Dict[str, Any]:
        try:
            safe_url = validate_public_url(url)
        except ValueError as exc:
            return {"ok": False, "url": url, "title": "", "text": "", "error": str(exc)}

        try:
            headers = {
                "User-Agent": "PodcastOS/2.1 (+https://github.com/SiddSynth/Podcast-OS)"
            }
            response = requests.get(
                safe_url,
                headers=headers,
                timeout=8,
                allow_redirects=False,
                stream=True,
            )

            # Handle safe single redirect if any
            if response.is_redirect and response.headers.get("location"):
                redirect_url = response.headers["location"]
                try:
                    safe_redirect = validate_public_url(redirect_url)
                except ValueError as exc:
                    return {"ok": False, "url": safe_url, "title": "", "text": "", "error": f"Blocked redirect: {exc}"}
                response = requests.get(
                    safe_redirect,
                    headers=headers,
                    timeout=8,
                    allow_redirects=False,
                    stream=True,
                )
                safe_url = safe_redirect

            if response.status_code != 200:
                return {
                    "ok": False,
                    "url": safe_url,
                    "title": "",
                    "text": "",
                    "error": f"HTTP {response.status_code} from target website.",
                }

            content_type = (response.headers.get("content-type") or "").lower()
            if "text/html" not in content_type and "text/plain" not in content_type:
                return {
                    "ok": False,
                    "url": safe_url,
                    "title": "",
                    "text": "",
                    "error": f"Unsupported content type: {content_type or 'unknown'}",
                }

            raw_bytes = b""
            for chunk in response.iter_content(chunk_size=16384):
                raw_bytes += chunk
                if len(raw_bytes) > MAX_RESPONSE_BYTES:
                    break

            html = raw_bytes.decode(response.encoding or "utf-8", errors="replace")
            soup = BeautifulSoup(html, "html.parser")
            page_title = soup.title.string.strip() if soup.title and soup.title.string else ""

            for tag in soup(["script", "style", "meta", "noscript", "svg", "iframe"]):
                tag.extract()

            text = soup.get_text(separator=" ")
            lines = (line.strip() for line in text.splitlines())
            chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
            cleaned_text = "\n".join(chunk for chunk in chunks if chunk)

            return {
                "ok": True,
                "url": safe_url,
                "title": page_title,
                "text": sanitize_untrusted_text(cleaned_text, max_chars=12000),
                "error": None,
            }
        except Exception as exc:
            return {"ok": False, "url": safe_url, "title": "", "text": "", "error": str(exc)}

    def scrape(self, url: str) -> str:
        res = self.scrape_with_meta(url)
        if res["ok"]:
            return res["text"]
        return f"Scrape unavailable: {res['error']}"
