from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import gemini
from backend.app.agents.transcript_parser import parse_transcript, TranscriptError
from backend.app.agents.shorts_finder import ShortsFinderAgent
from backend.app.main import app
from backend.app.database import SessionLocal
from backend.app.models import AnalyticsEntry

SRT = """1
00:00:01,123 --> 00:00:07,987
आशा: Quiet rooms make a real difference.

2
00:00:05,000 --> 00:00:08,000
Itna sound is distracting.

3
00:00:12,000 --> 00:00:13,500
A completely separate phrase.
"""


@pytest.fixture
def client():
    with TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000),
                    headers={"x-podcastos-local": "1"}) as test_client:
        try:
            yield test_client
        finally:
            gemini.connection.disconnect()


def test_fidelity_export_and_clip_quote():
    agent = ShortsFinderAgent()
    cues = parse_transcript(SRT)["segments"]
    assert cues[0]["speaker"] == "आशा"
    assert cues[0]["start_sec"] == 1.123
    assert cues[0]["end_sec"] == 7.987
    clipped = agent.recalculate_clip(SRT, 1.5, 4)
    assert clipped["original_excerpt"] == "आशा: Quiet rooms make a real difference."
    assert clipped["cue_ids"] == ["cue-1"]
    assert clipped["srt_content"] == "1\n00:00:00,000 --> 00:00:02,500\nआशा: Quiet rooms make a real difference.\n"
    overlap = agent.recalculate_clip(SRT, 6.25, 8)
    assert overlap["cue_ids"] == ["cue-1", "cue-2"]
    assert "00:00:01,737" in overlap["srt_content"]
    assert "00:00:01,750" in overlap["srt_content"]
    assert "separate phrase" not in overlap["original_excerpt"]


@pytest.mark.parametrize("start,end", [(9, 11), (4, 2), (0, 3), (7, 30), (None, 4), (float("nan"), 4)])
def test_invalid_ranges_never_substitute_another_cue(start, end):
    with pytest.raises(TranscriptError):
        ShortsFinderAgent().recalculate_clip(SRT, start, end)


@pytest.mark.parametrize("source,timing", [
    ("[00:04] Alice: One timestamp.", "start_only"),
    ("[00:04] Alice: One timestamp.\n[00:09] Ash: Final start.", "inferred_end"),
    ("Speakerless plain text, aur thoda Hindi.", "untimed"),
])
def test_inferred_and_untimed_source_has_no_srt(source, timing):
    parsed = parse_transcript(source)
    assert parsed["segments"][0]["timing"] == timing
    assert parsed["segments"][-1]["end_sec"] is None
    assert parsed["duration_sec"] is None
    clips = ShortsFinderAgent().run(transcript_text=source)["clips"]
    assert clips and all(clip["srt_content"] is None for clip in clips)
    assert not any(clip["editorial_assessment"]["timing_verified"] for clip in clips)


def test_short_vtt_voice_numeric_speech_and_reversed_input(client):
    data = "WEBVTT\n\nIntro\n00:01.123 --> 00:03.126 align:start\n<v आशा>123</v>"
    result = client.post("/shorts/find", json={"transcript_text": data}).json()
    assert result["clips"][0]["original_excerpt"] == "आशा: 123"
    assert result["segments"][0]["timestamp"] == "00:01.123"
    assert client.post("/shorts/find", json={"transcript_text": data.replace("03.126", "00.234")}).status_code == 422


def test_uploaded_document_retrieval_and_removal(client):
    kb = client.get("/kb").json()[0]
    uploaded = client.post(f"/kb/{kb['id']}/upload", files={"file": ("field.txt", b"Needlevox reverberation calibrator documentation.")})
    assert uploaded.status_code == 200
    doc = uploaded.json()
    expected = "Needlevox reverberation calibrator documentation."
    hit = client.post("/podcastgpt/chat", json={"query": "Needlevox calibrator"}).json()
    assert hit["quote"] == expected and hit["document_id"] == doc["id"]
    assert client.get(f"/kb/document/{doc['id']}/preview").json()["preview"] == expected
    assert client.delete(f"/kb/document/{doc['id']}").status_code == 200
    assert client.post("/podcastgpt/chat", json={"query": "Needlevox calibrator"}).json()["insufficient_evidence"]
    with SessionLocal() as db:
        assert all(not item.meta_data or "query" not in item.meta_data for item in db.query(AnalyticsEntry))


def test_workspace_export_and_delete(client):
    episode = client.post("/episodes", json={"title": "Workspace test", "raw_transcript": SRT}).json()
    assert episode["clips_json"] and episode["segments_json"]
    exported = client.get("/workspace/export").json()["workspace"]
    assert any(row["raw_transcript"] == SRT.strip() for row in exported["episodes"])
    assert client.request("DELETE", "/workspace", json={"confirmation": "wrong"}).status_code == 422
    assert client.request("DELETE", "/workspace", json={"confirmation": "DELETE"}).status_code == 200
    assert client.get(f"/episodes/{episode['id']}").status_code == 404
    assert client.get("/prompts").json() == []
    assert not client.get("/workspace/export").json()["workspace"]["uploads"]


def test_secret_transitions_and_local_consent(client, monkeypatch):
    calls = []
    key = "synthetic-key-no-provider-access"
    def simulated_provider(candidate, model, prompt, *args):
        calls.append((candidate, model, prompt))
        if candidate != key:
            raise gemini.GeminiError("Gemini rejected the request.", 400)
        if model != gemini.DEFAULT_MODEL:
            raise gemini.GeminiError("Model unavailable.", 400)
        if "source_transcript" in prompt:
            return ('{"linkedin_post":"review","twitter_thread":["draft"],"newsletter":"draft",'
                    '"linkedin_carousel":[],"short_caption":"draft","hooks":[]}', 23)
        return "OK", 2

    monkeypatch.setattr(gemini, "generate", simulated_provider)
    assert client.get("/settings").json()["gemini"]["status"] == "disconnected"
    payload = {"transcript_text": "Synthetic private passage."}
    assert client.post("/content/repurpose", json=payload).json()["execution_mode"] == "deterministic"
    assert not calls
    assert client.put("/settings/gemini", json={"key": key, "model": gemini.DEFAULT_MODEL}).json()["status"] == "verified"
    assert "private passage" not in calls[0][2]
    assert key not in client.get("/settings").text
    assert client.put("/settings/gemini", json={"key": key, "model": "gemini-unavailable"}).status_code == 400
    assert client.put("/settings/gemini", json={"key": "synthetic-rejected-test-key", "model": gemini.DEFAULT_MODEL}).status_code == 400
    assert client.get("/settings").json()["gemini"]["model"] == gemini.DEFAULT_MODEL
    assert client.get("/settings").json()["gemini"]["status"] == "verified"
    before = len(calls)
    assert client.post("/content/repurpose", json=payload).json()["execution_mode"] == "deterministic"
    assert client.post("/content/repurpose", json={**payload, "use_demo": True, "use_gemini": True}).json()["execution_mode"] == "demo"
    assert len(calls) == before
    response = client.post("/content/repurpose", json={**payload, "use_gemini": True})
    assert response.status_code == 200 and response.json()["execution_mode"] == "live"
    assert payload["transcript_text"] in calls[-1][2]
    assert client.post("/settings/gemini/test").json()["status"] == "verified"
    assert client.delete("/settings/gemini").json()["masked_key"] is None
    assert client.post("/content/repurpose", json={**payload, "use_gemini": True}).status_code == 409


def test_gemini_key_pattern_accepts_dot_auth_keys_and_rejects_invalid_chars(client, monkeypatch):
    valid_dot_key = "AQ.SyntheticAuthKeyFormat_0123456789-abcdef"
    monkeypatch.setattr(gemini, "generate", lambda *args: ("OK", 1))
    assert client.put("/settings/gemini", json={"key": valid_dot_key, "model": gemini.DEFAULT_MODEL}).status_code == 200
    assert valid_dot_key not in client.get("/settings").text
    assert client.delete("/settings/gemini").status_code == 200
    for invalid in ("AQ.has space inside 1234567890", "AQ.has=equals_123456789012345", "AQ.has\nnewline_123456789012345"):
        assert client.put("/settings/gemini", json={"key": invalid, "model": gemini.DEFAULT_MODEL}).status_code == 400


@pytest.mark.parametrize("status, expected", [(403, 400), (404, 400), (429, 429), (500, 502)])
def test_provider_error_bodies_are_not_exposed(monkeypatch, status, expected):
    class Response:
        status_code = status
        def json(self):
            raise AssertionError("Provider error response should never be read.")
    monkeypatch.setattr(gemini.requests.Session, "post", lambda *args, **kwargs: Response())
    with pytest.raises(gemini.GeminiError) as failure:
        gemini.generate("placeholder", gemini.DEFAULT_MODEL, "verification")
    assert failure.value.status_code == expected


def test_origin_host_and_mutation_guard(client):
    assert client.post("/episodes", json={}, headers={"origin": "https://unrelated.example"}).status_code == 403
    assert client.get("/episodes", headers={"host": "unrelated.example"}).status_code == 403
    assert client.post("/episodes", json={}, headers={"x-podcastos-local": ""}).status_code == 403


def test_native_settings_requires_loopback_peer():
    for peer, status_code in [("192.0.2.100", 403), ("::ffff:127.0.0.1", 200), ("::1", 200)]:
        client = TestClient(app, base_url="http://127.0.0.1", client=(peer, 50000))
        assert client.get("/settings").status_code == status_code


def test_public_fixture_regenerates_and_has_identical_source():
    import json
    from tests.generate_demo import build_fixture
    fixture = json.loads(Path("frontend/lib/vercelBackend/sample.generated.json").read_text(encoding="utf-8"))
    assert fixture == build_fixture()

def test_gemini_timeout_and_revoked_key(monkeypatch, client):
    key = "synthetic-key-for-revocation-test"
    model = gemini.DEFAULT_MODEL
    monkeypatch.setattr(gemini, "generate", lambda *args: ("OK", 1))
    assert client.put("/settings/gemini", json={"key": key, "model": model}).status_code == 200

    def rejected(*args):
        raise gemini.GeminiError("Gemini rejected the request.", 400)

    monkeypatch.setattr(gemini, "generate", rejected)
    assert client.post("/settings/gemini/test").status_code == 400
    status = client.get("/settings").json()["gemini"]
    assert status["status"] == "failing" and status["checked_at"]
    assert key not in str(status)

    def timeout(*args, **kwargs):
        raise gemini.requests.Timeout("opaque test provider message")

    monkeypatch.undo()
    monkeypatch.setattr(gemini.requests.Session, "post", timeout)
    with pytest.raises(gemini.GeminiError) as failure:
        gemini.generate(key, model, "connection test")
    assert failure.value.status_code == 504
    assert "opaque test provider message" not in str(failure.value)


def test_docx_and_pdf_preview_and_retrieval(client):
    from io import BytesIO
    from docx import Document
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    docx_bytes = BytesIO()
    docx = Document()
    docx.add_paragraph("Aphelion pedestal is a synthetic DOCX fixture.")
    docx.save(docx_bytes)

    pdf_bytes = BytesIO()
    writer = PdfWriter()
    page = writer.add_blank_page(width=200, height=200)
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({
            NameObject("/F1"): DictionaryObject({
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            })
        })
    })
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 11 Tf 10 120 Td (Fireweed bracket is a synthetic PDF fixture.) Tj ET")
    page[NameObject("/Contents")] = stream
    writer.write(pdf_bytes)

    kb = client.get("/kb").json()[0]
    for filename, raw, query in (
        ("fixture.docx", docx_bytes, "Aphelion pedestal"),
        ("fixture.pdf", pdf_bytes, "Fireweed bracket"),
    ):
        uploaded = client.post(f"/kb/{kb['id']}/upload", files={"file": (filename, raw.getvalue())})
        assert uploaded.status_code == 200, uploaded.text
        doc_id = uploaded.json()["id"]
        assert query in client.get(f"/kb/document/{doc_id}/preview").json()["preview"]
        assert client.post("/podcastgpt/chat", json={"query": query}).json()["document_id"] == doc_id
        assert client.delete(f"/kb/document/{doc_id}").status_code == 200


def test_legacy_migration_preserves_source_and_disables_old_secrets(tmp_path, monkeypatch):
    from sqlalchemy import create_engine, select
    from sqlalchemy.orm import Session

    from backend.app import models
    from backend.app.config import settings
    from backend.app.database import Base
    from backend.app.main import migrate_workspace

    target = tmp_path / "legacy.txt"
    target.write_text("Fictional legacy calibration notes.", encoding="utf-8")
    monkeypatch.setattr(settings, "UPLOADS_DIRECTORY", str(tmp_path))
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        kb = models.KnowledgeBase(name="Synthetic previous database")
        db.add(kb)
        db.flush()
        doc = models.Document(kb_id=kb.id, name="legacy.txt", file_type="txt", file_size=30,
                              path=str(target), status="processed")
        episode = models.Episode(title="Old episode", raw_transcript=SRT, clips_json=[{"id": "old"}])
        db.add_all([doc, episode, models.Setting(key="GEMINI_API_KEY", value="synthetic-obsolete-value")])
        db.commit()
        migrate_workspace(db)
        migrate_workspace(db)
        stored = db.get(models.DocumentSource, doc.id)
        assert stored.raw_bytes == target.read_bytes()
        assert "Fictional legacy" in stored.extracted_text
        assert episode.raw_transcript == SRT
        assert episode.clips_json[0]["cue_ids"] and episode.clips_json[0]["srt_content"]
        assert db.scalars(select(models.Setting).where(models.Setting.key == "GEMINI_API_KEY")).first() is None
    engine.dispose()

def test_shortlist_rejects_excerpt_without_source(client):
    episode = client.post("/episodes", json={"title": "Source fidelity", "raw_transcript": SRT}).json()
    clip = episode["clips_json"][0]
    rejected = client.patch(f"/episodes/{episode['id']}", json={
        "shortlisted_clips_json": [{**clip, "original_excerpt": "Unsupported quote."}]
    })
    assert rejected.status_code == 422
    saved = client.patch(f"/episodes/{episode['id']}", json={"shortlisted_clips_json": [clip]})
    cut = saved.json()["shortlisted_clips_json"][0]
    assert cut["original_excerpt"] == clip["original_excerpt"]
    assert cut["srt_content"] == clip["srt_content"]


def test_scraper_keeps_validated_address_and_certificate_hostname(monkeypatch):
    from backend.app.tools import scraper

    class Response:
        status = 200
        headers = {"Content-Type": "text/plain"}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get_redirect_location(self):
            return False

        def read(self, *args, **kwargs):
            return b"Synthetic public page"

    class Pool:
        def __init__(self, address, **options):
            assert address == "93.184.215.14"
            assert options["server_hostname"] == options["assert_hostname"] == "brand.example"
            assert options["cert_reqs"] == "CERT_REQUIRED"

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def request(self, method, path, **options):
            assert method == "GET" and path == "/about"
            assert options["headers"]["Host"] == "brand.example"
            assert options["redirect"] is False
            return Response()

    monkeypatch.setattr(scraper, "resolve_public_url", lambda url: (url, ("93.184.215.14",)))
    monkeypatch.setattr(scraper.urllib3, "HTTPSConnectionPool", Pool)
    assert scraper.WebScrapeTool().scrape("https://brand.example/about") == "Synthetic public page"

def test_empty_oversized_and_unreadable_inputs(client):
    assert client.post("/episodes", json={"title": "Empty source", "raw_transcript": " "}).status_code == 422
    oversized = client.post("/shorts/find", json={"transcript_text": "x" * 500_001})
    assert oversized.status_code == 422
    assert "at most 500,000 characters" in oversized.json()["detail"]
    kb = client.get("/kb").json()[0]
    response = client.post(f"/kb/{kb['id']}/upload", files={"file": ("invalid.txt", bytes([255, 254, 0]))})
    assert response.status_code == 422

def test_independent_cut_bounds_can_be_saved_concurrently(client):
    from concurrent.futures import ThreadPoolExecutor

    created = client.post("/episodes", json={"title": "Parallel shortlist", "raw_transcript": SRT}).json()
    first = created["clips_json"][0]
    # Both choices share a transcript quote and candidate ID, but represent distinct trims.
    original = 1.5
    end = 4
    a = client.post("/shorts/recalculate", json={"transcript_text": SRT, "start_sec": original, "end_sec": end}).json()
    b = client.post("/shorts/recalculate", json={"transcript_text": SRT, "start_sec": original, "end_sec": end - 0.5}).json()
    assert a["original_excerpt"] == b["original_excerpt"]

    path = f"/episodes/{created['id']}/shortlist"

    def save(clip, desired=True):
        return client.put(path, json={"clip": clip, "saved": desired})

    clips = [{**first, **selection} for selection in [a, b]]
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert all(response.status_code == 200 for response in pool.map(save, clips))
    assert save(clips[0]).status_code == 200  # idempotent retry
    current = client.get(f"/episodes/{created['id']}").json()["shortlisted_clips_json"]
    assert {clip["end_sec"] for clip in current} == {end, end - 0.5}

    removed = save(clips[0], False)
    assert removed.status_code == 200
    assert [clip["end_sec"] for clip in removed.json()["shortlisted_clips_json"]] == [end - 0.5]


def test_report_shortlists_are_scoped_to_each_episode_or_standalone(client):
    report = client.post("/guests/research", json={"name": "Maya", "use_demo": True}).json()
    path = f"/guests/report/{report['id']}"
    chosen = []
    for label in ("One", "Two"):
        created = client.post("/episodes", json={"title": label, "raw_transcript": "One passage."}).json()
        item = {"id": "question", "category": "Custom", "text": label + " question"}
        assert client.put(path + "/shortlist", json={"episode_id": created["id"], "shortlist": [item]}).is_success
        chosen.append((created["id"], item))
    standalone = {"id": "question", "category": "Custom", "text": "Standalone"}
    assert client.put(path + "/shortlist", json={"shortlist": [standalone]}).is_success
    for ep_id, item in chosen:
        episode = client.get(f"/episodes/{ep_id}").json()
        assert episode["research_report_id"] == report["id"]
        assert episode["selected_questions_json"] == [item]
    assert client.get(path).json()["analysis_raw"]["shortlist"] == [standalone]

def test_workspace_export_original_bytes_and_disk_error(client, monkeypatch):
    import base64
    from backend.app.routers import workspace

    kb = client.get("/kb").json()[0]["id"]
    original = "An owned fictional export fixture. कैप्शन".encode("utf-8")
    upload = client.post(f"/kb/{kb}/upload", files={"file": ("backup.txt", original)})
    assert upload.status_code == 200
    backup = client.get("/workspace/export")
    assert backup.status_code == 200
    assert backup.headers["Content-Disposition"] == 'attachment; filename="podcastos-workspace.json"'
    row = next(item for item in backup.json()["workspace"]["uploads"] if item["document_id"] == upload.json()["id"])
    assert base64.b64decode(row["base64"]) == original

    def full_disk(*args, **kwargs):
        raise OSError("Synthetic disk failure")

    monkeypatch.setattr(workspace, "TemporaryFile", full_disk)
    failed = client.get("/workspace/export")
    assert failed.status_code == 507
    assert "disk space" in failed.json()["detail"]
    assert client.get("/kb").json()[0]["documents"]


def test_zero_audience_values_remain_measured_and_invalid_values_are_rejected(client):
    data = {"brand_name": "Fictional sponsor", "audience_metrics": {
        "monthly_downloads": 0, "target_cpm": 24, "estimated_ctr_percent": 0,
    }}
    result = client.post("/sponsors/outreach", json=data)
    assert result.status_code == 200
    assert [entry["value"] for entry in result.json()["metrics_calculation"]["breakdown"]] == [
        "0 downloads/views", "$0.00", "~0 visits",
    ]
    data["audience_metrics"]["target_cpm"] = -1
    assert client.post("/sponsors/outreach", json=data).status_code == 422
