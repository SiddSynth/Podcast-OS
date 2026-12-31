# Release verification

Baseline `7e978190e20958f3664583828788f7e7e80e61a0`. Local branch `codex/production-hardening`.

**Verdict** The private edition passes the documented native Windows and Linux checks and the Linux Docker Compose check. Remaining environment and manual checks are listed below.

See the [control inventory](control-inventory.md) for individual controls and partially exercised states.

## Functional coverage

| Area and mode | Prerequisite and action | Expected state and failure behavior | Evidence | Status |
| --- | --- | --- | --- | --- |
| Studio, private | Import a local SRT through the file input | Episode appears in Cutting Room with source text and timed selections. Invalid inputs receive an error. | B01, backend transcript and episode checks | PASS |
| Studio, private | Open/resume any episode or import YouTube captions | Restore the chosen session and offer local transcript import when captions are unavailable. | B05, B11 and B15 cover reload, restart, caption fallback and playback with a fixture. Live YouTube is pending. | PASS with fixture |
| Studio, public | Open Curated Demo and try private imports | Fictional clips available. Private writes and uploads rejected. | B03–B04 | PASS |
| Navigation | Keyboard command palette, mobile layout, legacy wrappers, help dialog | Palette opens and escapes. Legacy pages run their actual workflows. | B02, B03, B06–B09, B11 and B21. Complete manual focus-order review remains open. | PASS for exercised paths |
| Cutting Room, private | Recalculate, shortlist, reload and export | Boundaries clamp to the selected source cues. Invalid ranges do not substitute another passage. Saved state survives reload and restart. | B01, B05, backend cue/overlap tests | PASS |
| Cutting Room, both | Select and promote candidates, inspect storyboard and timeline, and open the passage in Repurpose | Selected cue/clip remains source-linked. Inferred bounds are labelled provisional. | B12, B15, B22 and B23 cover selection, gaps, keyboard tabs, metadata fallback, source-player seek and caption copy. | PASS for exercised paths |
| Cutting Room, public | Recalculate on a fictional sample | Precomputed sample cuts and exports available. Boundary recalculation requires the private edition. | B03 | Intentionally unavailable by design |
| Search, private | Positive, negative, scoped and uploaded-document search | Quotes reference their source. Jumps select the source cue or document. Removed documents produce a miss. | B02, B07 and B19, positive and negative Python fixtures | PASS |
| Prepare, private and public | Load fictional dossier, shortlist, save and resume an interview plan | JSON contents reflect the saved shortlist. Name-only lookup returns questions without claiming a biography. | B09, B13 and B24 cover editing, category traversal, clipboard, scoped resume and JSON. A live public-source check returned the expected excerpt. | PASS for exercised paths |
| Repurpose, private | Create drafts, switch all formats, edit, copy, export and save | Copy and export reflect the user's edits. Source snapshot remains separate. Drafts persist after reload. | B06 checks clipboard and TXT bytes, including edited carousel | PASS |
| Partnerships | Generate fictional or custom brand drafts and validate metrics | Given 18,000 impressions at $22 CPM, the example shows $396. Custom metrics use supplied inputs. Drafts remain manual. | B09, B17, B25 and sponsor API tests cover mobile math, source outcomes and edited clipboard text. A live public-source check returned the expected excerpt. | PASS for exercised paths |
| Knowledge Base | Upload UTF-8 text, PDF, DOCX and inspect | Valid text retrievable. Unsupported formats rejected. Deleting removes original and search data. | B07 text workflow, PDF and DOCX parsed synthetic fixtures in Python | PASS |
| Prompt Library | Create, edit, cancel, favorite, filter, copy, navigate and reload | Persist successful changes, surface failures and cancel superseded reads. | B08, B16 and B24 cover persistence, retry, stale filters, clipboard and workflow links. | PASS |
| Analytics | Read private counts and provider measurements | Counts come from local rows. Unavailable usage and service errors are represented distinctly. Raw transcript queries are excluded. | B20, B26 and backend analytics tests. | PASS |
| Settings, private | Connect, reject, replace, retest, remember or disconnect Gemini | Preserve verified keys on failed replacement. Check a restored key before sending a passage. Return masked status and enforce per-draft consent. | B14, B18 and Python tests with simulated provider. Native Windows Credential Manager round trip ran with a synthetic key. | PASS with fake provider |
| Settings, workspace data | Export then delete with confirmation | Export includes originals. Deletion clears active workspace records and resets the key. | B05, B20 and backend deletion tests, including a failed vault cleanup followed by a successful retry | PASS |
| Settings, public | Inspect or alter keys and workspace data | Fixed mode and status only, with blocked access to private data. | B04 | Intentionally unavailable by design |
| Editing accessibility | Move through input, inspector, draft and outreach tabs with a keyboard | Each tab identifies its named panel. Removing a focused clip returns focus to the shortlist tab. Results and errors expose live announcements. The selected tab remains identifiable in forced colors. | B12, B27 and the Windows NVDA speech check below | PASS for exercised paths |

Backend tests also cover an upgrade from a synthetic prior schema, oversized and malformed input safeguards, unsafe URL rejection and serialization of exact cue provenance.

## Windows release evidence

- 49 Python tests and 27 Playwright scenarios passed. The Windows browser run covered credential opt-in and retesting, exact clip handoffs, the read-only demo, prompt filter races, source retrieval and analytics failures, and editing accessibility in normal and forced colors. Browser tests also verified zero measured runs and unavailable provider usage after clearing the disposable workspace.
- npm audit and pip-audit reported zero known vulnerabilities in the pinned runtime dependencies. Python reported no broken requirements.
- Example cut at 1.500–4.000 seconds from a cue spanning 1.123–7.987 seconds. The rebased subtitle ends at 00:00:02,500 and carries the source speech unchanged. The saved export references cue-1.
- FFmpeg's `ffprobe` independently read both actual SubRip exports. The bundled Maya export yielded two cues ending at 46.000 seconds. The recalculated Unicode export yielded one cue spanning 0.000–2.500 seconds and preserved the source text.
- The automated benchmark generated four Maya candidates, three Rohan candidates and two untimed Hinglish candidates. On this Windows run, 25 repetitions gave median generation times of 1.479 ms, 0.787 ms and 0.134 ms respectively. The untimed sample produced zero subtitles.

### NVDA

Portable NVDA 2026.3.2 ran alongside an isolated Chrome window and a disposable PodcastOS workspace. The test captured speech generated by NVDA for that window with the silent synthesizer. NVDA announced the Edit Package and Transcript & Search tabs, the addition and removal of a shortlisted clip, and the return to the selected Shortlist tab. In Repurpose it announced a simulated draft error, the successful retry, and the label and field type of the first thread editor.

The focused follow-up passed browser checks for keyboard entry into the named Edit Package and Call Agenda panels, the live draft-save status and persistence after reload, and the live Partnerships completion status. Both Chrome window modes timed out waiting for foreground speech. NVDA announcements for those actions remain unverified.

## Linux verification

- Docker Engine 29.10.2 and Compose 5.8.1 ran in a disposable Ubuntu 24.04 LTS guest on the local Windows host. A clean Compose stage of the accessibility revision built both services, reached healthy status with a loopback-only frontend and unpublished backend, and exported the same subtitle and original Unicode upload after recreating both containers.
- The native install used Python 3.11.15 and Node.js 24.18.0. The hash-locked install, npm lockfile install, lint, TypeScript and production build passed. The backend ran 48 passing tests and skipped the native Windows Credential Manager test. The generated fixture check and sample benchmark passed. npm audit reported zero known vulnerabilities.
- All 27 Playwright scenarios passed using Chromium's headless shell on Ubuntu. The credential test confirmed the session-only fallback on Linux. The editing accessibility scenario passed with forced colors enabled for the selected-tab check.
- A separate clean source stage verified native startup, the exact packaged SRT, and byte-for-byte recovery of the saved cut and original document after SQLite backup and restore. The same updated smoke test passed on Windows.

## Reproduce

Run these commands from the development checkout.

- Backend `python -m pytest -q`, `python -m tests.generate_demo --check`, `python -m tests.benchmark_sample`, and `python -m pip check`.
- Audit the full Python lock with `python -m pip_audit --disable-pip --require-hashes -r backend/requirements.txt` in a separate test environment with pip-audit installed.
- Frontend `npm ci`, `npm run lint`, `npm run build`, `npm run typecheck`, `npm audit --audit-level=moderate`, and `npm run test:release`. Install Chromium with `npx playwright install --with-deps --only-shell chromium` on Ubuntu. The Windows run used an installed Chrome executable through `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.
- Compose on a local Docker engine with port 3000 free. Use `python scripts/buyer_package.py --stage <new-directory>` and `python scripts/smoke_compose.py <new-directory>`. The test builds both services in a fresh Compose project, inspects the published ports and checks a saved cut and upload after recreating the containers.
- [GitHub Actions](https://github.com/SiddSynth/Podcast-OS/actions) will run the added native Windows/Linux, Chromium and Linux Compose checks after the branch reaches GitHub. The review branch is local, so CI artifacts are pending.

The allowlisted source tree also passed a separate native install with no workspace database or local environment file. The running product reproduced the bundled 46-second SRT byte-for-byte. The local restore test saved that cut and a Unicode document, copied the stopped SQLite database, cleared the disposable workspace, restored the backup and verified the same subtitle and original upload bytes after restart.

## Live public source verification

In an isolated local workspace, Prepare and Partnerships both retrieved the specified public IANA documentation page and included its example-domain registration statement in the returned source material. Prepare labelled the source and left the career timeline empty. The checks used read-only public retrieval and a fixed test name. [IANA Example Domains](https://www.iana.org/help/example-domains)

## Release gates still open

- Windows Docker Desktop mount verification is deferred. Docker Desktop and WSL 2 are absent on the Windows test host. The completed Docker Engine check used the Linux guest's filesystem.
- Authorized live Gemini and YouTube caption checks. Provider transitions and consent are exercised with synthetic inputs.
- A human editor benchmark including time to three usable briefs, keep rates and quote/timing corrections. The automated script measures only deterministic generation on fictional and Hinglish fixtures.
