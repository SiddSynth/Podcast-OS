import io
import os
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app, preseed_database
from backend.app.tools.url_safety import validate_public_url
from backend.app.agents.transcript_parser import parse_transcript, build_srt_from_segments


@pytest.fixture(scope="module")
def client():
    preseed_database()
    with TestClient(app) as c:
        yield c


def test_health_endpoint(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["database"] == "connected"
    assert body["chromadb"] == "ready"
    assert body["execution_mode"] in ("live", "deterministic")


def test_ssrf_blocks_private_and_local_urls():
    for bad in [
        "http://127.0.0.1:8000",
        "http://localhost:3000",
        "http://10.0.0.1/admin",
        "http://169.254.169.254/latest/meta-data",
        "ftp://example.com/file",
        "file:///etc/passwd",
    ]:
        with pytest.raises(ValueError):
            validate_public_url(bad)


def test_curated_demo_episode_and_clips(client):
    res = client.post("/episodes/demo", headers={"X-Session-Id": "test-sess-1"})
    assert res.status_code == 200
    ep = res.json()
    assert ep["is_sample"] is True
    assert ep["has_timestamps"] is True
    assert len(ep["clips_json"]) >= 2
    for clip in ep["clips_json"]:
        assert clip["verified_in_transcript"] is True
        assert clip["timestamp_start"] is not None
        assert clip["srt_content"] is not None
        assert "heuristic_score" in clip["editorial_assessment"]


def test_timed_vs_untimed_transcript_parsing():
    timed_raw = "[00:00:10] Host: Welcome.\n[00:00:25] Guest: Glad to be here."
    timed = parse_transcript(timed_raw)
    assert timed["has_timestamps"] is True
    assert timed["segments"][0]["start_sec"] == 10.0
    assert build_srt_from_segments(timed["segments"]) is not None

    untimed_raw = "Host: Welcome.\nGuest: Glad to be here without any timecodes."
    untimed = parse_transcript(untimed_raw)
    assert untimed["has_timestamps"] is False
    assert all(s["timestamp"] is None and s["start_sec"] is None for s in untimed["segments"])
    assert build_srt_from_segments(untimed["segments"]) is None


def test_shorts_untimed_does_not_fabricate_timestamps_or_srt(client):
    res = client.post(
        "/shorts/find",
        json={
            "transcript_text": (
                "Host: Why do teams over-edit pauses?\n"
                "Guest: Because silence feels uncomfortable on a timeline even when listeners need half a second to absorb an insight."
            )
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["has_timestamps"] is False
    assert data["transcript_available"] is True
    assert data["execution_mode"] in ("live", "deterministic")
    for clip in data["clips"]:
        assert clip["timestamp_start"] is None
        assert clip["timestamp_end"] is None
        assert clip["srt_content"] is None
        assert clip["verified_in_transcript"] is True


def test_shorts_recalculate_updates_excerpt(client):
    raw = (
        "[00:00:08] Host: First topic here.\n"
        "[00:00:20] Guest: Second topic with real substance about microphones and acoustics in small rooms.\n"
        "[00:00:50] Host: Third topic wrap up."
    )
    res = client.post(
        "/shorts/recalculate",
        json={"transcript_text": raw, "start_sec": 18, "end_sec": 50, "clip_title": "Acoustics"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["timestamp_start"] == "00:18"
    assert body["timestamp_end"] == "00:50"
    assert "microphones and acoustics" in body["original_excerpt"]
    assert body["srt_content"] is not None


def test_podcastgpt_search_and_insufficient_evidence(client):
    ok = client.post("/podcastgpt/chat", json={"query": "noise gates underwater room acoustics"})
    assert ok.status_code == 200
    ok_body = ok.json()
    assert ok_body["insufficient_evidence"] is False
    assert ok_body["timestamp"] is not None
    assert "Maya Nair" in (ok_body["speaker"] or "")

    miss = client.post("/podcastgpt/chat", json={"query": "superconducting tokamak plasma confinement"})
    assert miss.status_code == 200
    assert miss.json()["insufficient_evidence"] is True


def test_guest_research_demo_and_honest_unknown(client):
    demo = client.post("/guests/research", json={"name": "Maya Nair", "use_demo": True})
    assert demo.status_code == 200
    assert demo.json()["execution_mode"] == "demo"
    assert len(demo.json()["questions_generated"]) >= 5

    # Unknown clearly fictional name with no sources should not fabricate biography
    unknown = client.post("/guests/research", json={"name": "Zqxwvut Plmoknijb 99182"})
    assert unknown.status_code == 200
    body = unknown.json()
    assert body["status"] == "insufficient_sources"
    assert body["analysis_raw"]["verified_background"] == []


def test_repurpose_and_sponsor_outreach_honesty(client):
    rep = client.post(
        "/content/repurpose",
        json={
            "transcript_text": "Audio reliability matters more than spec sheets because firmware dropouts ruin great interviews.",
            "tone": "Analytical",
        },
    )
    assert rep.status_code == 200
    rep_body = rep.json()
    assert "reliability" in rep_body["linkedin_post"].lower()

    sp = client.post(
        "/sponsors/outreach",
        json={
            "brand_name": "Acme Microphones",
            "audience_metrics": {"monthly_downloads": 10000, "target_cpm": 20.0, "estimated_ctr_percent": 1.0},
        },
    )
    assert sp.status_code == 200
    sp_body = sp.json()
    assert sp_body["metrics_calculation"]["has_user_metrics"] is True
    assert "$200.00" in str(sp_body["metrics_calculation"]["breakdown"])


def test_kb_session_isolation_and_validation(client):
    kbs = client.get("/kb").json()
    kb_id = kbs[0]["id"]

    # Reject unsupported file extension
    bad = client.post(
        f"/kb/{kb_id}/upload",
        headers={"X-Session-Id": "sess-alpha"},
        files={"file": ("malware.exe", io.BytesIO(b"MZ"), "application/octet-stream")},
    )
    assert bad.status_code == 400

    # Upload valid txt in sess-alpha
    up = client.post(
        f"/kb/{kb_id}/upload",
        headers={"X-Session-Id": "sess-alpha"},
        files={"file": ("notes.txt", io.BytesIO(b"[00:00:05] Host: Testing KB isolation."), "text/plain")},
    )
    assert up.status_code == 200
    doc_id = up.json()["id"]

    # sess-beta must NOT see sess-alpha's document
    beta_docs = client.get("/kb", headers={"X-Session-Id": "sess-beta"}).json()[0]["documents"]
    assert all(d["id"] != doc_id for d in beta_docs)

    # sess-beta cannot preview or delete sess-alpha's document
    assert client.get(f"/kb/document/{doc_id}/preview", headers={"X-Session-Id": "sess-beta"}).status_code == 403
    assert client.delete(f"/kb/document/{doc_id}", headers={"X-Session-Id": "sess-beta"}).status_code == 403

    # sess-alpha can preview and delete
    assert client.get(f"/kb/document/{doc_id}/preview", headers={"X-Session-Id": "sess-alpha"}).status_code == 200
    assert client.delete(f"/kb/document/{doc_id}", headers={"X-Session-Id": "sess-alpha"}).status_code == 200


def test_analytics_and_settings_guard(client):
    an = client.get("/analytics")
    assert an.status_code == 200
    an_body = an.json()
    assert an_body["estimated_api_cost"] is None
    assert an_body["token_usage_measured"] is False

    st = client.post("/settings", json={"key": "GEMINI_API_KEY", "value": "test"})
    assert st.status_code == 403
