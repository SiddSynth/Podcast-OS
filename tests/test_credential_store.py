from concurrent.futures import ThreadPoolExecutor
import json
from threading import Event

import pytest
from fastapi.testclient import TestClient

from backend.app import gemini
from backend.app.credential_store import CredentialStoreError, CredentialStoreUnavailable, workspace_credential_store
from backend.app.main import app
from backend.app.routers import settings, workspace

KEY = "synthetic-credential-store-fixture"
REPLACEMENT = "synthetic-credential-store-replacement"
MODEL = "gemini-release-check"


class MemoryStore:
    payload = None
    fail_writes = False
    fail_removal = False

    def read(self):
        return self.payload

    def write(self, payload):
        if self.fail_writes:
            raise CredentialStoreError()
        self.payload = payload

    def remove(self):
        if self.fail_removal:
            raise CredentialStoreError()
        self.payload = None


def test_restored_key_requires_a_successful_check_before_a_draft(monkeypatch):
    prompts = []
    rejected = False

    def provider(_key, _model, prompt, *_args):
        prompts.append(prompt)
        if rejected:
            raise gemini.GeminiError("Synthetic provider rejection.", 400)
        return ("OK", 1)

    monkeypatch.setattr(gemini, "generate", provider)
    store = MemoryStore()
    gemini.Connection(store).configure(KEY, MODEL, remember=True)
    connection = gemini.Connection(store)
    status = connection.public_status()
    assert status["status"] == "unchecked"
    assert status["storage"] == "windows-credential-manager"
    assert status["checked_at"] is None
    assert KEY not in json.dumps(status)

    prompts.clear()
    with pytest.raises(gemini.GeminiError, match="Test the saved"):
        connection.draft("private synthetic test transcript")
    assert prompts == []
    rejected = True
    with pytest.raises(gemini.GeminiError, match="Synthetic provider rejection"):
        connection.test()
    assert connection.public_status()["status"] == "failing"
    with pytest.raises(gemini.GeminiError, match="Test the saved"):
        connection.draft("private synthetic test transcript")
    assert len(prompts) == 1
    rejected = False
    assert connection.test()["status"] == "verified"
    connection.draft("private synthetic test transcript")
    assert prompts[-1] == "private synthetic test transcript"


def test_verified_replacement_can_switch_to_session_and_clear_saved_record(monkeypatch):
    monkeypatch.setattr(gemini, "generate", lambda *args: ("OK", 1))
    store = MemoryStore()
    connection = gemini.Connection(store)
    connection.configure(KEY, MODEL, remember=True)
    store.fail_writes = True
    with pytest.raises(gemini.GeminiError, match="could not save"):
        connection.configure(REPLACEMENT, gemini.DEFAULT_MODEL, remember=True)
    assert connection.public_status()["model"] == MODEL
    assert json.loads(store.payload)["key"] == KEY
    assert connection.configure(REPLACEMENT, gemini.DEFAULT_MODEL)["storage"] == "session"
    assert store.payload is None
    assert gemini.Connection(store).public_status()["status"] == "disconnected"


def test_unavailable_or_unreadable_store_can_be_recovered(monkeypatch):
    def unexpected_call(*_args):
        pytest.fail("Unrequested provider call")

    monkeypatch.setattr(gemini, "generate", unexpected_call)
    with pytest.raises(gemini.GeminiError, match="storage is unavailable"):
        gemini.Connection().configure(KEY, MODEL, remember=True)
    store = MemoryStore()
    store.payload = b"invalid fixture"
    connection = gemini.Connection(store)
    assert connection.public_status()["masked_key"] is None
    assert connection.public_status()["storage_notice"]
    assert connection.disconnect()["storage_notice"] is None
    assert store.payload is None


def test_disconnect_wins_over_an_inflight_verification(monkeypatch):
    entered = Event()
    allow_response = Event()

    def provider(*_args):
        entered.set()
        assert allow_response.wait(5)
        return ("OK", 1)

    monkeypatch.setattr(gemini, "generate", provider)
    store = MemoryStore()
    connection = gemini.Connection(store)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(connection.configure, KEY, MODEL, remember=True)
        try:
            assert entered.wait(5)
            connection.disconnect()
        finally:
            allow_response.set()
        with pytest.raises(gemini.GeminiError, match="connection changed"):
            pending.result(timeout=5)
    assert connection.public_status()["status"] == "disconnected"
    assert store.payload is None


def test_workspace_deletion_reports_vault_error_and_can_retry(monkeypatch):
    monkeypatch.setattr(gemini, "generate", lambda *args: ("OK", 1))
    store = MemoryStore()
    connection = gemini.Connection(store)
    monkeypatch.setattr(settings, "connection", connection)
    monkeypatch.setattr(workspace, "connection", connection)
    with TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000),
                    headers={"x-podcastos-local": "1"}) as client:
        episode = client.post("/episodes", json={"title": "Vault cleanup fixture", "raw_transcript": "A fictional recording."})
        assert episode.status_code == 200
        stored = client.put("/settings/gemini", json={"key": KEY, "model": MODEL, "remember": True})
        assert stored.json()["storage"] == "windows-credential-manager"
        store.fail_removal = True
        assert client.delete("/settings/gemini").status_code == 503
        confirmation = {"confirmation": "DELETE"}
        assert client.request("DELETE", "/workspace", json=confirmation).status_code == 503
        assert any(row["id"] == episode.json()["id"] for row in client.get("/episodes").json())
        store.fail_removal = False
        assert client.request("DELETE", "/workspace", json=confirmation).status_code == 200
        assert client.get("/episodes").json() == []
        assert client.get("/settings").json()["gemini"]["status"] == "disconnected"
        assert store.payload is None


def test_native_vault_round_trip_and_workspace_scoping(tmp_path):
    database = tmp_path / "buyer.db"
    store = workspace_credential_store(database)
    if store is None:
        pytest.skip("Windows Credential Manager is unavailable on this platform")
    try:
        assert store.read() is None
    except CredentialStoreUnavailable:
        pytest.skip("The Windows sign-in has no native credential set")
    try:
        store.write(b"synthetic-native-os-round-trip")
        assert workspace_credential_store(database).read() == b"synthetic-native-os-round-trip"
        assert workspace_credential_store(tmp_path / "another.db").read() is None
        store.remove()
        assert store.read() is None
    finally:
        store.remove()
