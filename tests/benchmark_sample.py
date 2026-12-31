"""Measure deterministic candidate generation on three fictional sources."""
from statistics import median
from time import perf_counter

from backend.app.agents.sample_episodes import SAMPLE_EPISODE_1, SAMPLE_EPISODE_2
from backend.app.agents.shorts_finder import ShortsFinderAgent


def main():
    samples = {
        "Maya": SAMPLE_EPISODE_1["raw_transcript"],
        "Rohan": SAMPLE_EPISODE_2["raw_transcript"],
        "Hinglish": (
            "आशा: Room ka sound accha hona chahiye. Test the room before recording.\n"
            "Ravi: Haan, ek moving blanket can reduce reflections from a bare wall."
        ),
    }
    agent = ShortsFinderAgent()
    for name, transcript in samples.items():
        times = []
        for _ in range(25):
            started = perf_counter()
            result = agent.run(transcript_text=transcript)
            times.append((perf_counter() - started) * 1000)
        clips = result["clips"]
        assert clips and all(row["cue_ids"] and row["verified_in_transcript"] for row in clips)
        count = sum(bool(row["srt_content"]) for row in clips)
        assert count == (0 if name == "Hinglish" else len(clips))
        print(f"{name} | {len(clips)} candidates | {count} subtitle exports | median {median(times):.3f} ms")


if __name__ == "__main__":
    main()
