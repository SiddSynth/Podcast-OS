"""Test-only ASGI entry point for browser coverage without a live provider."""
import json

from backend.app import gemini
from backend.app.main import app
from backend.app.agents import shorts_finder
from backend.app.routers import episodes
from backend.app.tools.scraper import WebScrapeTool

VERIFIED_KEY = "release-smoke-provider-placeholder"
REPLACEMENT_KEY = "release-smoke-replacement-placeholder"


def fake_generate(key, model, prompt, system=None, mime=None):
    models = {VERIFIED_KEY: "gemini-release-check", REPLACEMENT_KEY: "gemini-release-replacement"}
    if key not in models:
        raise gemini.GeminiError("The fake provider rejected this key.", 400)
    if model != models[key]:
        raise gemini.GeminiError("The fake provider could not find this model.", 400)
    if mime != "application/json":
        return "OK", None
    return json.dumps({
        "linkedin_post": "Synthetic provider draft from the " + ("replacement" if key == REPLACEMENT_KEY else "original") + " connection.",
        "twitter_thread": ["Synthetic post"],
        "newsletter": "Synthetic newsletter",
        "linkedin_carousel": [{"slide_number": 1, "title": "Synthetic slide", "content": "Synthetic text"}],
        "short_caption": "Synthetic caption",
        "hooks": ["Synthetic hook"],
    }), 19


gemini.generate = fake_generate

def fake_captions(video_id):
    if video_id != "fixtures001":
        return [], "No captions in this browser fixture."
    return [
        {"start": 1.125, "duration": 6.155, "text": "Fictional caption about a microphone stand and its placement."},
        {"start": 9.475, "duration": 4.5, "text": "A separate fixture cue with enough words to stand alone."},
    ], None


episodes.fetch_youtube_snippets = shorts_finder.fetch_youtube_snippets = fake_captions


def fake_video_metadata(video_id):
    if video_id == "missing0002":
        return None, None
    return "Fixture video", "Fixture channel"


def fake_brand_source(_self, url, *_args, **_kwargs):
    if url == "https://fictional-acoustics.example/":
        return {"ok": True, "url": url, "title": "Fictional Acoustics",
                "text": "Fictional Acoustics makes reusable acoustic panels for community recording rooms."}
    return {"ok": False, "url": url, "error": "Synthetic website outage."}


episodes.get_youtube_metadata = shorts_finder.get_youtube_metadata = fake_video_metadata
WebScrapeTool.scrape_with_meta = fake_brand_source
