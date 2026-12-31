# PodcastOS

PodcastOS turns transcripts into source-backed clip candidates and an editor handoff. Import UTF-8 TXT, SRT or VTT, inspect and shortlist cuts, and export Markdown, CSV, JSON or SRT. The workspace also holds guest plans, written drafts, prompts and searchable documents.

## Private installation

Use one backend process on a trusted local machine. Keep the ports on loopback. Separate installations use separate SQLite databases and upload directories.

### Docker Compose

With Docker Engine and Compose v2, or Docker Desktop running Linux containers, run from the repository root.

```sh
docker compose up --build -d
docker compose ps
```

Open [Studio](http://127.0.0.1:3000) when both services are healthy. The database persists under `database/`. Use `docker compose stop` and `docker compose up -d` to restart.

### Native

Use Python 3.11.15 and Node.js 24.18.0. In a terminal at the repository root, run the following.

Windows PowerShell

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install --require-hashes -r backend/requirements.txt
.venv/Scripts/python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

Linux

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r backend/requirements.txt
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

If your distribution lacks Python 3.11 and you use uv, run `uv python install 3.11.15` and `"$(uv python find --managed-python 3.11.15)" -m venv .venv` to create the environment. Then run the install and server commands above. [Installing Python with uv](https://docs.astral.sh/uv/guides/install-python/)

Start the frontend in a second terminal.

```sh
cd frontend
npm ci
npm run build
npm run start -- --hostname 127.0.0.1
```

Open [Studio](http://127.0.0.1:3000). Import, search and template drafting work without credentials. Copy `backend/.env.example` to `backend/.env` to override data paths. Relative paths resolve at the repository root. If the backend port changes, set the server-side `BACKEND_API_URL` in `frontend/.env.local`.

## First editor handoff

1. Choose **Import Transcript** and select `backend/app/agents/maya.srt`, or open the built-in fictional demo.
2. Select a candidate in Cutting Room. Review the source cues and notes, then add it to the shortlist.
3. Open **Shortlist** to export the handoff. Subtitle cues are clamped to the cut and rebased to its start.
4. Use **Repurpose** to draft from the clip. Review, edit, copy or export the result, and use **Save drafts to episode** to retain edits.

Untimed TXT yields passages. Inline timestamps give known starts and provisional boundaries. SRT downloads require explicit cue bounds. With a partial cut, whole cue text stays intact because the source supplies cue-level timing. Check word boundaries against the recording. Use YouTube captions only when you have permission to process the recording. Import a local transcript if captions are unavailable.

## Optional Gemini

In **Settings**, enter a key and model ID, then select **Connect and verify key**. The verification uses a synthetic prompt. By default the key stays in backend memory for the session and clears on restart. Native Windows users can opt into **Remember this key in Windows Credential Manager** for the current Windows user and workspace database path. After a restart, select **Test key** before sending a passage. **Disconnect** removes the saved entry. Linux and Docker use session storage.

Use the **Send … to Google Gemini** checkbox to opt in each time you request a Gemini draft. Keep sensitive material local, particularly when using unpaid Gemini. Guest and brand source lookups may contact external sites when requested.

[Gemini keys](https://ai.google.dev/gemini-api/docs/api-key) · [Gemini API terms](https://ai.google.dev/gemini-api/terms) · [Windows Credential Manager](https://learn.microsoft.com/en-us/windows/win32/api/wincred/ns-wincred-credentialw)

## Retention and upgrades

Settings exports readable JSON with originals encoded in base64. For a restorable backup, stop the backend and copy `database/podcast_os.db` or the SQLite file at your configured path. To restore, stop the backend, keep a copy of the current database, and replace it with the backed-up file. Restart the backend and verify the episode, shortlist and document previews. Keep legacy `uploads/` with a pre-upgrade backup.

**Delete workspace data** clears active database records, managed uploads and the Gemini connection, including its saved Windows credential. Downloaded exports and backups are separate copies.

The first run imports readable legacy uploads into SQLite, rebuilds clips from the stored transcript, and removes former shared credential rows. Rotate keys that were saved with the old runtime override. The old `chroma/` folder is an offline archive. Review and remove it separately once the upgrade and backup are confirmed.

## Public demo

The Vercel runtime serves fixed fictional data. Preview it locally with `PODCASTOS_PUBLIC_DEMO=1` on the frontend. Sample edits are temporary. Real imports, workspace writes and key connections require the private installation.

See [release verification](docs/qa-matrix.md).

## License

MIT License
