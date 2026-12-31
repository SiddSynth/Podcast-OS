"""Exercise an installed buyer source tree using local synthetic data."""
import argparse
from base64 import b64decode
import json
import os
from pathlib import Path
from shutil import copyfile
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener


def require_fresh_stage(source: Path):
    state = source / "database" / "podcast_os.db"
    config = (source / ".env", source / "backend" / ".env", source / "frontend" / ".env.local")
    if state.exists() or any(path.exists() for path in config):
        raise ValueError("Use a fresh stage without workspace data or local configuration.")
    return state


def local_client(port):
    opener = build_opener(ProxyHandler({}))
    root = f"http://127.0.0.1:{port}"

    def call(path, payload=None, method=None, *, content_type="application/json"):
        body = payload if isinstance(payload, bytes) or payload is None else json.dumps(payload).encode("utf-8")
        with opener.open(Request(root + path, data=body, method=method, headers={
            "Content-Type": content_type, "X-PodcastOS-Local": "1",
        }), timeout=6) as response:
            return json.load(response)

    return call


def require_free_ports(*ports):
    for port in ports:
        with socket.socket() as listener:
            if os.name != "nt":
                listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                listener.bind(("127.0.0.1", port))
            except OSError as exc:
                raise RuntimeError(f"Loopback port {port} is unavailable for the local smoke test.") from exc


def wait_ready(call):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        try:
            status = call("/api/health")
            if status.get("reachable") and status.get("runtime") == "private":
                return
        except (URLError, TimeoutError):
            pass
        time.sleep(0.2)
    raise RuntimeError("Staged private workspace did not become ready.")


def add_release_fixture(source, call):
    settings = call("/api/backend/settings")
    if settings["gemini"]["status"] != "disconnected":
        raise RuntimeError("A fresh workspace must start in deterministic mode.")
    workspace = call("/api/backend/workspace/export")["workspace"]
    if workspace["uploads"] or any(
        not episode["is_sample"] or episode["shortlisted_clips_json"] or episode["repurposed_drafts_json"]
        for episode in workspace["episodes"]
    ):
        raise RuntimeError("The running workspace already contains episodes or uploads.")
    raw = (source / "backend/app/agents/maya.srt").read_text(encoding="utf-8")
    episode = call("/api/backend/episodes", {"title": "Buyer smoke fixture", "raw_transcript": raw})
    clip = episode["clips_json"][0]
    expected = (source / "docs/examples/maya-first-clip.srt").read_text(encoding="utf-8")
    if clip["srt_content"] != expected:
        raise RuntimeError("The installed app did not reproduce the packaged cue export.")
    call(f"/api/backend/episodes/{episode['id']}/shortlist", {"clip": clip, "saved": True}, "PUT")
    kb_id = call("/api/backend/kb")[0]["id"]
    original = "Fictional recovery fixture. कैप्शन\r\n".encode("utf-8")
    boundary = "podcastos-smoke-fixture"
    upload = (
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="file"; filename="recovery.txt"\r\n'
        "Content-Type: text/plain\r\n\r\n"
    ).encode("ascii") + original + f"\r\n--{boundary}--\r\n".encode("ascii")
    doc_id = call(f"/api/backend/kb/{kb_id}/upload", upload,
                  content_type=f"multipart/form-data; boundary={boundary}")["id"]

    def verify_workspace():
        exported = call("/api/backend/workspace/export")["workspace"]
        saved = next(ep for ep in exported["episodes"] if ep["id"] == episode["id"])["shortlisted_clips_json"][0]
        document = next(row for row in exported["uploads"] if row["document_id"] == doc_id)
        if saved["srt_content"] != expected or b64decode(document["base64"]) != original:
            raise RuntimeError("The installed workspace did not retain the original clip and upload.")

    return verify_workspace


def run(source: Path, port: int):
    state = require_fresh_stage(source)
    env = {**os.environ, "NEXT_TELEMETRY_DISABLED": "1", "VERCEL": "0", "PODCASTOS_PUBLIC_DEMO": "0"}
    for name in ("DATABASE_URL", "UPLOADS_DIRECTORY", "COMPOSE_PRIVATE_NETWORK"):
        env.pop(name, None)
    backend_port = port + 1
    require_free_ports(port, backend_port)
    env["BACKEND_API_URL"] = f"http://127.0.0.1:{backend_port}"
    processes = []
    call = local_client(port)

    def start_backend():
        child = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port",
             str(backend_port), "--no-access-log", "--no-proxy-headers"], cwd=source, env=env
        )
        processes.append(child)
        return child

    try:
        backend = start_backend()
        processes.append(subprocess.Popen(
            ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", str(port)],
            cwd=source / "frontend", env=env,
        ))
        wait_ready(call)
        verify_workspace = add_release_fixture(source, call)

        with TemporaryDirectory(prefix="podcastos-smoke-backup-") as directory:
            backup = Path(directory) / "workspace.db"
            backend.terminate()
            backend.wait(timeout=10)
            copyfile(state, backup)
            backend = start_backend()
            wait_ready(call)
            verify_workspace()

            call("/api/backend/workspace", {"confirmation": "DELETE"}, "DELETE")
            cleared = call("/api/backend/workspace/export")["workspace"]
            if cleared["episodes"] or cleared["uploads"]:
                raise RuntimeError("The disposable workspace was not cleared before restore.")
            backend.terminate()
            backend.wait(timeout=10)
            copyfile(backup, state)
            start_backend()
            wait_ready(call)
            verify_workspace()
        print("Buyer stage passed: blank start, exact sample SRT and original upload after restart and backup restore.")
    finally:
        for child in reversed(processes):
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait(timeout=10)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--port", type=int, default=3350)
    args = parser.parse_args()
    run(args.source.resolve(), args.port)


if __name__ == "__main__":
    main()
