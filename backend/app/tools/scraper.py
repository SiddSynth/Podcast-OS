from urllib.parse import urljoin, urlsplit

import certifi
import urllib3
from bs4 import BeautifulSoup

from backend.app.tools.base import BaseScrapeTool
from backend.app.tools.url_safety import resolve_public_url, sanitize_untrusted_text

MAX_RESPONSE_BYTES = 1_000_000


def fetch_website(url: str):
    for _ in range(3):
        url, addresses = resolve_public_url(url)
        parsed = urlsplit(url)
        hostname = parsed.hostname.encode("idna").decode("ascii")
        headers = {"Host": "[" + hostname + "]" if ":" in hostname else hostname,
                   "User-Agent": "PodcastOS/2.2", "Accept-Encoding": "identity"}
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query
        secure = parsed.scheme == "https"
        failure = None
        for address in addresses[:4]:
            pool = (
                urllib3.HTTPSConnectionPool(address, port=443, server_hostname=hostname,
                                            assert_hostname=hostname, cert_reqs="CERT_REQUIRED", ca_certs=certifi.where())
                if secure else urllib3.HTTPConnectionPool(address, port=80)
            )
            try:
                with pool:
                    response = pool.request(
                        "GET", path, headers=headers, redirect=False, retries=False,
                        timeout=urllib3.Timeout(total=6, connect=2, read=4),
                        preload_content=False, decode_content=False,
                    )
                    with response:
                        redirect = response.get_redirect_location()
                        if redirect:
                            url = urljoin(url, redirect)
                            break
                        if response.status != 200:
                            raise ValueError(f"The website responded with HTTP {response.status}.")
                        content_type = response.headers.get("Content-Type", "").split(";", 1)[0].lower()
                        if content_type not in {"text/html", "text/plain"}:
                            raise ValueError("The website did not return readable HTML or text.")
                        if response.headers.get("Content-Encoding", "identity").lower() != "identity":
                            raise ValueError("The website returned an unsupported encoding.")
                        data = response.read(MAX_RESPONSE_BYTES + 1, decode_content=False)
                        if len(data) > MAX_RESPONSE_BYTES:
                            raise ValueError("The website response exceeds the reading limit.")
                        return url, data
            except (OSError, urllib3.exceptions.HTTPError) as exc:
                failure = exc
        else:
            raise ValueError("The website could not be reached.") from failure
    raise ValueError("The website redirected too many times.")


class WebScrapeTool(BaseScrapeTool):
    def scrape_with_meta(self, url: str) -> dict:
        try:
            source_url, raw = fetch_website(url)
            soup = BeautifulSoup(raw, "html.parser")
            title = soup.title.get_text(strip=True) if soup.title else ""
            for tag in soup(["script", "style", "meta", "noscript", "svg", "iframe"]):
                tag.decompose()
            text = sanitize_untrusted_text(soup.get_text(" ", strip=True))
            if not text:
                raise ValueError("No readable website content was found.")
            return {"ok": True, "url": source_url, "title": title, "text": text, "error": None}
        except ValueError as exc:
            return {"ok": False, "url": "", "title": "", "text": "", "error": str(exc)}

    def scrape(self, url: str) -> str:
        result = self.scrape_with_meta(url)
        return result["text"] if result["ok"] else "Website unavailable."
