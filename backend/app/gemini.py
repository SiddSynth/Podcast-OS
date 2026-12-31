"""Gemini credentials and explicit consent for one private workspace."""
from datetime import datetime, timezone
import json
from threading import Lock
import re

import requests

from backend.app.config import db_file
from backend.app.credential_store import (
    CredentialStore,
    CredentialStoreError,
    CredentialStoreUnavailable,
    workspace_credential_store,
)

DEFAULT_MODEL = "gemini-flash-latest"
KEY_PATTERN = re.compile(r"[A-Za-z0-9_.-]{20,200}")
MODEL_PATTERN = re.compile(r"gemini-[a-z0-9][a-z0-9.-]{0,79}")


class GeminiError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def generate(key, model, prompt, system=None, mime=None):
    body = {"contents": [{"parts": [{"text": prompt}]}]}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if mime:
        body["generationConfig"] = {"responseMimeType": mime}
    try:
        with requests.Session() as client:
            client.trust_env = False
            response = client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key}, json=body,
                timeout=(3, 15), allow_redirects=False,
            )
    except requests.Timeout:
        raise GeminiError("Gemini timed out. Try again or draft locally.", 504) from None
    except requests.RequestException:
        raise GeminiError("Gemini could not be reached. Check your connection.") from None
    code = response.status_code
    if code in (400, 401, 403):
        raise GeminiError("Gemini rejected the request. Check the key, model and project access.", 400)
    if code == 404:
        raise GeminiError("Gemini could not find that model. Choose a model available to your project.", 400)
    if code == 429:
        raise GeminiError("Gemini quota or rate limit reached. Try later or draft locally.", 429)
    if code != 200:
        raise GeminiError("Gemini is temporarily unavailable.")
    try:
        result = response.json()
        parts = result["candidates"][0]["content"]["parts"]
        text = "".join(part.get("text", "") for part in parts if not part.get("thought")).strip()
        tokens = result.get("usageMetadata", {}).get("totalTokenCount")
        if not text or key in text:
            raise ValueError()
        return text, tokens if type(tokens) is int and tokens >= 0 else None
    except (ValueError, TypeError, KeyError, IndexError, AttributeError):
        raise GeminiError("Gemini returned no usable text. Try again or draft locally.") from None


class Connection:
    def __init__(self, store: CredentialStore | None = None):
        self.lock = Lock()
        self.store = store
        self.stored = False
        self.storage_notice = None
        self.key = None
        self.model = DEFAULT_MODEL
        self.status = "disconnected"
        self.checked_at = None
        self.verified_for_drafts = False
        self.revision = 0
        self._restore()

    def _restore(self):
        if self.store is None:
            return
        try:
            payload = self.store.read()
        except CredentialStoreUnavailable:
            self.store = None
            self.storage_notice = "Windows Credential Manager is unavailable in this sign-in. Session storage is available."
            return
        except CredentialStoreError:
            # The read failed, so be conservative about a pre-existing record.
            self.stored = True
            self.storage_notice = "Windows could not read the saved Gemini entry. Replace it or disconnect it."
            return
        if payload is None:
            return
        self.stored = True
        try:
            entry = json.loads(payload)
            key, model = entry["key"], entry["model"]
            if not KEY_PATTERN.fullmatch(key) or not MODEL_PATTERN.fullmatch(model):
                raise ValueError()
        except (ValueError, TypeError, KeyError):
            self.storage_notice = "The saved Gemini entry could not be read. Replace it or disconnect it."
            return
        self.key, self.model = key, model
        self.status = "unchecked"

    def _public_status(self):
        return {
            "status": self.status, "model": self.model,
            "masked_key": "••••••••" if self.key else None,
            "checked_at": self.checked_at,
            "storage": "windows-credential-manager" if self.stored else "session",
            "persistent_storage_available": self.store is not None,
            "storage_notice": self.storage_notice,
        }

    def public_status(self):
        with self.lock:
            return self._public_status()

    def configure(self, key, model, *, remember=False):
        if not KEY_PATTERN.fullmatch(key):
            raise GeminiError("Enter a valid Gemini API key.", 400)
        if not MODEL_PATTERN.fullmatch(model):
            raise GeminiError("Enter a Gemini model ID, such as gemini-flash-latest.", 400)
        if remember and self.store is None:
            raise GeminiError("Persistent credential storage is unavailable. Choose session storage.", 409)
        with self.lock:
            revision = self.revision
        generate(key, model, "Reply with OK. This is a connectivity check.")
        with self.lock:
            if self.revision != revision:
                raise GeminiError("The connection changed. Refresh Settings and try again.", 409)
            if remember:
                try:
                    self.store.write(json.dumps({"key": key, "model": model}).encode("utf-8"))
                except CredentialStoreError:
                    raise GeminiError("Windows could not save the Gemini key. Retry or choose session storage.", 503) from None
            else:
                self._remove_saved_credential()
            self.stored = remember
            if self.store is not None:
                self.storage_notice = None
            self.key, self.model = key, model
            self.verified_for_drafts = True
            self.revision += 1
            self._mark("verified")
            return self._public_status()

    def _mark(self, status):
        self.status = status
        self.checked_at = datetime.now(timezone.utc).isoformat()

    def _remove_saved_credential(self):
        if not self.stored:
            return
        try:
            self.store.remove()
        except CredentialStoreError:
            raise GeminiError("Windows could not remove the saved Gemini key. Retry from the original Windows account.", 503) from None

    def disconnect(self):
        with self.lock:
            self._remove_saved_credential()
            self.stored = False
            if self.store is not None:
                self.storage_notice = None
            self.key = None
            self.model = DEFAULT_MODEL
            self.status = "disconnected"
            self.checked_at = None
            self.verified_for_drafts = False
            self.revision += 1
            return self._public_status()

    def _call(self, prompt, system=None, mime=None, *, testing=False):
        with self.lock:
            key, model, revision = self.key, self.model, self.revision
            if not key:
                raise GeminiError("Connect and verify your Gemini key in Settings first.", 409)
            if not self.verified_for_drafts and not testing:
                raise GeminiError("Test the saved Gemini key in Settings before sending a transcript.", 409)
        try:
            result = generate(key, model, prompt, system, mime)
        except GeminiError:
            with self.lock:
                if revision == self.revision:
                    self._mark("failing")
            raise
        with self.lock:
            if revision != self.revision:
                raise GeminiError("The connection changed during the request. Try again.", 409)
            self.verified_for_drafts = True
            self._mark("verified")
        return result

    def test(self):
        self._call("Reply with OK. This is a connectivity check.", testing=True)
        return self.public_status()

    def draft(self, prompt, system=None, mime=None):
        return self._call(prompt, system, mime)


connection = Connection(workspace_credential_store(db_file))
