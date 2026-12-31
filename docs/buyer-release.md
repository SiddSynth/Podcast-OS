# Buyer release handoff

## Listing draft

PodcastOS helps podcast producers turn their transcript into a clip shortlist and an editing handoff. Review the original lines, verify the source cues and export cut notes, CSV, JSON or timestamped subtitles. Use the same private workspace for interview plans, searchable reference documents, written drafts and sponsor notes.

The private edition runs locally. The fictional demo previews the workflow. Repurpose can use the buyer's Gemini project for a selected passage after the buyer opts in.

## Reproduce the example

Use the fictional Maya transcript at [maya.srt](../backend/app/agents/maya.srt). Select its first candidate in Cutting Room. It uses cue-3 and cue-4, covering 01:02.000–01:48.000 in the supplied fixture. Exporting subtitles rebases those source cues to 00:00.000–00:46.000. The [expected SRT](examples/maya-first-clip.srt) comes from the same generated fixture used by the public demo.

Use the preview to check wording, and the transcript timeline to check bounds. Export the handoff for an editor who has access to the source recording.

## Installation and troubleshooting

Follow the [quickstart](../README.md). The native verification used Python 3.11.15, Node.js 24.18.0 and installed Chrome on Windows. [Release verification](qa-matrix.md) records the checks still open.

| Symptom | Action |
| --- | --- |
| Studio shows the backend is offline | Verify the backend process is running and Settings reports “Connected.” If ports changed, confirm the frontend server points to the actual backend URL. |
| Import rejects a caption file | Check its cue boundaries and UTF-8 encoding. Use TXT for material without trustworthy timestamps. |
| YouTube captions are unavailable | Export or obtain an authorized transcript and import TXT, SRT or VTT. |
| Repurpose cannot verify a model | Check the Gemini model ID and project status. The local drafting controls remain available. |
| A saved Gemini key shows unchecked | In Settings, select **Test key**. A renamed or relocated workspace database has a new credential entry. Disconnect from the old workspace before moving it. |
| Remembering a Gemini key is unavailable | Use a session key. Persistence requires the native Windows app and access to the current sign-in's Credential Manager. |
| An upgrade cannot read a legacy upload | Keep the original database and uploads backup. Reimport the original document when available. |

## Distribution status

The repository README declares MIT. A standalone LICENSE, copyright line and third-party notices are pending owner approval for the paid archive. The local review ZIP includes the exact proposed files. The clean installation tree and the ZIP use a source allowlist. The ZIP adds a SHA-256 manifest and is verified by reading its contents back. The inventory excludes local configuration, databases, uploads, recordings and test fixtures.

From the source checkout, list candidate files with `python scripts/buyer_package.py --inventory`. For an install check use `--stage <new-directory>`. To create only a local review ZIP, supply <code>--output</code>, <code>--version</code> and <code>--review-materials</code>. The paid archive requires owner approval, a repository `LICENSE` and `NOTICE`, and the complete Lucide and Feather text at `third-party-licenses/lucide-react.txt`. With those files in place, `--output <directory> --version 2.2.0 --distribution-approved` creates a verified ZIP and prints its SHA-256 checksum.

## Editorial benchmark worksheet

Use the Maya transcript for both passes. Start with the transcript and a blank editor handoff. For the manual pass, record elapsed time to three usable briefs. Repeat in PodcastOS with the same brief criteria. Have an editor review the briefs without knowing the route used to produce them. For each pass, record elapsed time, count retained, timing corrections and quote corrections. The automated candidate-generation timings in the release matrix measure computation on fixtures separately.
