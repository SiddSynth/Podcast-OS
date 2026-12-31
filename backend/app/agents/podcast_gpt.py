"""Local extractive transcript retrieval with source cue references."""
import math
import re

from backend.app.agents.sample_episodes import SAMPLE_EPISODE_1, SAMPLE_EPISODE_2
from backend.app.agents.transcript_parser import parse_transcript, TranscriptError

TOKEN = re.compile(r"[^\W_]+", re.UNICODE)
STOP = frozenset("a about an and are at be can did do does for from how i in is it me of on or that the this to was were what where which who why with you".split())


def keywords(value):
    return set(TOKEN.findall(value.casefold())) - STOP


def search_sources(query, sources, demo=False):
    terms = keywords(query)
    matches = []
    for source in sources:
        try:
            cues = parse_transcript(source["text"])["segments"]
        except TranscriptError:
            continue
        for cue in cues:
            matching = terms & keywords(cue["text"])
            if not terms or len(matching) < math.ceil(len(terms) / 2):
                continue
            matches.append({
                "quote": cue["text"], "speaker": cue["speaker"], "timestamp": cue["timestamp"],
                "start_sec": cue["start_sec"], "episode": source["title"],
                "episode_id": source.get("episode_id"), "document_id": source.get("document_id"),
                "cue_id": cue["cue_id"], "source_link": source.get("source_link"),
                "similarity_score": round(len(matching) / len(terms), 3),
            })
    matches.sort(key=lambda item: item["similarity_score"], reverse=True)
    result = {"execution_mode": "demo" if demo else "deterministic", "related_chunks": matches[:5]}
    if not matches:
        return {**result, "insufficient_evidence": True,
                "answer": "No source passage matched enough search terms. Try an exact phrase or a narrower topic."}
    best = matches[0]
    return {
        **result, **best, "insufficient_evidence": False,
        "answer": f"Closest passage from {best['episode']}.",
        "similarity_label": "Search terms matched",
    }


def sample_sources():
    return [{"title": sample["title"], "text": sample["raw_transcript"]}
            for sample in (SAMPLE_EPISODE_1, SAMPLE_EPISODE_2)]
