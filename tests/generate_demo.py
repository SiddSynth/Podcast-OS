"""Regenerate the immutable public example from the same Python code buyers run."""
import argparse
import json
from pathlib import Path

from backend.app.agents.repurposer import ContentRepurposerAgent
from backend.app.agents.sample_episodes import SAMPLE_EPISODE_1, SAMPLE_GUEST_DOSSIER_MAYA
from backend.app.agents.shorts_finder import ShortsFinderAgent
from backend.app.agents.sponsor_outreach import SponsorOutreachAgent


def build_fixture():
    demo = ShortsFinderAgent().run(use_demo=True)
    episode = {
        "id": "demo-ep-014", "title": demo["episode_title"],
        "guest_name": SAMPLE_EPISODE_1["guest_name"], "source_type": "sample",
        "raw_transcript": SAMPLE_EPISODE_1["raw_transcript"], "segments_json": demo["segments"],
        "has_timestamps": demo["has_timestamps"], "clips_json": demo["clips"],
        "shortlisted_clips_json": [], "is_sample": True, "execution_mode": "demo",
    }
    repurposer = ContentRepurposerAgent()
    drafts = {}
    for clip in demo["clips"]:
        draft = repurposer.run(clip["original_excerpt"], source_episode=episode["title"])
        drafts[clip["id"]] = {**draft, "execution_mode": "demo", "is_sample": True,
                              "notice": "Fictional sample draft. Edit and review before use."}
    return {
        "episode": episode,
        "dossier": SAMPLE_GUEST_DOSSIER_MAYA,
        "drafts": drafts,
        "partnership": SponsorOutreachAgent().run(brand_name="FieldTone Acoustic Panels", use_demo=True),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    target = Path("frontend/lib/vercelBackend/sample.generated.json")
    fixture = json.dumps(build_fixture(), ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if parser.parse_args().check:
        assert target.read_text(encoding="utf-8") == fixture, "Regenerate with python -m tests.generate_demo"
    else:
        target.write_text(fixture, encoding="utf-8", newline="\n")
