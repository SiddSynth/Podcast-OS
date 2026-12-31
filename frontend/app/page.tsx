"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileSearch,
  Scissors,
  Repeat2,
  Handshake,
  Upload,
  Video,
  Play,
  ArrowRight,
  BookmarkCheck,
  Clock,
  AlertCircle,
} from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { apiFetch } from "@/lib/api";
import { ModeBadge } from "@/components/ModeBadge";

interface GuestReportSummary {
  id: number;
  summary: string;
  execution_mode: string;
  status: string;
  created_at: string;
  guest?: { id: number; name: string; company?: string };
}

export default function StudioHome() {
  const router = useRouter();
  const {
    episodes,
    activeEpisode,
    selectEpisodeById,
    loadCuratedDemo,
    createEpisodeSession,
    health,
  } = useEpisode();

  const [reports, setReports] = useState<GuestReportSummary[]>([]);
  const [showImportPanel, setShowImportPanel] = useState<"transcript" | "youtube" | null>(null);
  const [importTitle, setImportTitle] = useState("");
  const [importGuest, setImportGuest] = useState("");
  const [importTranscript, setImportTranscript] = useState("");
  const [importYoutubeUrl, setImportYoutubeUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<GuestReportSummary[]>("/guests/reports")
      .then((data) => {
        if (Array.isArray(data)) setReports(data.slice(0, 5));
      })
      .catch(() => {
        // Backend offline or empty; leave real empty state
      });
  }, []);

  const handleStartEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const title =
        importTitle.trim() ||
        (showImportPanel === "youtube" ? "YouTube Episode Session" : "Imported Transcript Session");
      await createEpisodeSession({
        title,
        guest_name: importGuest.trim() || undefined,
        source_type: showImportPanel === "youtube" ? "youtube" : "transcript",
        youtube_url: showImportPanel === "youtube" ? importYoutubeUrl.trim() : undefined,
        raw_transcript: showImportPanel === "transcript" ? importTranscript.trim() : undefined,
      });
      setShowImportPanel(null);
      setImportTitle("");
      setImportGuest("");
      setImportTranscript("");
      setImportYoutubeUrl("");
      router.push("/cutting-room");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not create episode session.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error("Choose a TXT, SRT or VTT file under 2 MB.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      setImportTranscript(text);
      if (!importTitle) setImportTitle(file.name.replace(/\.[^.]+$/, ""));
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not read the transcript file.");
    }
  };

  const shortlistCount = activeEpisode?.shortlisted_clips_json?.length || 0;
  const clipsCount = activeEpisode?.clips_json?.length || 0;
  const segmentsCount = activeEpisode?.segments_json?.length || 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Studio Workspace Header */}
      <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">
              What are you cutting next?
            </h1>
            <p className="text-sm text-[#686872] leading-relaxed">
              {health.runtime === "public-demo" ? "Explore a fictional transcript and its editing handoff. Use the private installation to import your own work." : "Import a transcript, shortlist source-backed clips, and prepare an editing handoff."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/prepare"
              className="btn-surface px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2"
            >
              <FileSearch className="w-4 h-4 text-[#AD94F5]" />
              <span>Research a Guest</span>
            </Link>
            <button
              type="button"
              disabled={health.runtime !== "private" || !health.reachable}
              onClick={() => setShowImportPanel(showImportPanel === "transcript" ? null : "transcript")}
              className="btn-surface px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2"
            >
              <Upload className="w-4 h-4 text-[#FF8257]" />
              <span>Import Transcript</span>
            </button>
            <button
              type="button"
              disabled={health.runtime !== "private" || !health.reachable}
              onClick={() => setShowImportPanel(showImportPanel === "youtube" ? null : "youtube")}
              className="btn-surface px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2"
            >
              <Video className="w-4 h-4 text-[#B8205A]" />
              <span>YouTube Link</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await loadCuratedDemo();
                router.push("/cutting-room");
              }}
              className="btn-pink px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-2"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Open Curated Demo</span>
            </button>
          </div>
        </div>

        {/* Inline Quick-Start Form (Transcript or YouTube) */}
        {showImportPanel && (
          <form onSubmit={handleStartEpisode} className="mt-6 pt-6 border-t border-[#E2E2E8] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-bold text-[#232326]">
                {showImportPanel === "youtube" ? "Start from a YouTube Episode" : "Import or Paste a Transcript"}
              </h2>
              <button
                type="button"
                onClick={() => setShowImportPanel(null)}
                className="text-xs text-[#686872] hover:text-[#232326]"
              >
                Cancel
              </button>
            </div>

            {!health.reachable && (
              <div className="p-3 rounded-xl bg-[#FFF1EC] border border-[#FFD3C4] text-xs text-[#A83812] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Start the private backend to import episodes, or open the fictional sample.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ep-title" className="block text-xs font-medium text-[#232326] mb-1">
                  Episode Title
                </label>
                <input
                  id="ep-title"
                  type="text"
                  value={importTitle}
                  onChange={(e) => setImportTitle(e.target.value)}
                  placeholder="e.g. Ep. 021 — Sound Design with Maya"
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
                />
              </div>
              <div>
                <label htmlFor="ep-guest" className="block text-xs font-medium text-[#232326] mb-1">
                  Guest Name (optional)
                </label>
                <input
                  id="ep-guest"
                  type="text"
                  value={importGuest}
                  onChange={(e) => setImportGuest(e.target.value)}
                  placeholder="e.g. Maya Nair"
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
                />
              </div>
            </div>

            {showImportPanel === "youtube" ? (
              <div>
                <label htmlFor="ep-yt" className="block text-xs font-medium text-[#232326] mb-1">
                  YouTube URL *
                </label>
                <input
                  id="ep-yt"
                  type="url"
                  required
                  value={importYoutubeUrl}
                  onChange={(e) => setImportYoutubeUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm font-mono"
                />
                <p className="text-xs text-[#686872] mt-1">
                  Requires available captions on the video. If captions are disabled, PodcastOS will ask for a pasted transcript instead of guessing moments.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="ep-tx" className="block text-xs font-medium text-[#232326]">
                    Transcript Text (.txt, .srt, .vtt, or [MM:SS] format) *
                  </label>
                  <label className="text-xs text-[#B8205A] font-medium cursor-pointer hover:underline">
                    Load .txt / .srt / .vtt file
                    <input type="file" aria-label="Import transcript file" accept=".txt,.srt,.vtt,.md" onChange={handleFileImport} className="sr-only" />
                  </label>
                </div>
                <textarea
                  id="ep-tx"
                  rows={5}
                  required
                  value={importTranscript}
                  onChange={(e) => setImportTranscript(e.target.value)}
                  placeholder="[00:00:12] Host: Welcome...&#10;Or paste untimed plain text."
                  className="w-full p-3 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm leading-relaxed"
                />
              </div>
            )}

            {formError && (
              <div role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {formError}
              </div>
            )}

            <div className="flex justify-end">
              <button type="submit" disabled={submitting} className="btn-pink px-5 py-2 rounded-xl text-xs">
                {submitting ? "Creating Episode Workspace..." : "Open in Cutting Room →"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Active Episode Lifecycle Strip */}
      <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#232326]">
              {activeEpisode ? `Active Session: ${activeEpisode.title}` : "Production Workflow"}
            </h2>
            <p className="text-xs text-[#686872]">
              {activeEpisode
                ? `${segmentsCount} transcript segments • ${clipsCount} clip candidates • ${shortlistCount} shortlisted`
                : "Select or create an episode to carry context across Prepare, Cutting Room, and Repurpose."}
            </p>
          </div>
          {activeEpisode && (
            <div className="flex items-center gap-2">
              {activeEpisode.is_sample && <ModeBadge mode="demo" label="Curated Sample" />}
              <span className="text-xs font-mono whitespace-nowrap shrink-0 px-2.5 py-1 rounded-full bg-[#f0eae1] text-[#251f1a] border border-[#d8cec2]">
                {activeEpisode.has_timestamps ? "Timed Transcript" : "Untimed Text"}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              step: "Prepare",
              href: "/prepare",
              icon: FileSearch,
              accent: "text-[#4A3293] bg-[#F3EFFD]",
              summary: reports.length > 0 ? `${reports.length} research brief(s) saved` : "Build guest brief & shortlist questions",
              cta: "Open Interview Wall",
            },
            {
              step: "Cutting Room",
              href: "/cutting-room",
              icon: Scissors,
              accent: "text-[#A83812] bg-[#FFF1EC]",
              summary: clipsCount > 0 ? `${clipsCount} moments • ${shortlistCount} shortlisted` : "Inspect transcript & find clips",
              cta: "Open Timeline",
            },
            {
              step: "Repurpose",
              href: "/repurpose",
              icon: Repeat2,
              accent: "text-[#B8205A] bg-[#FDF2F7]",
              summary: shortlistCount > 0 ? `${shortlistCount} shortlisted clip(s) ready to adapt` : "Draft posts, threads & newsletters",
              cta: "Open Drafts",
            },
            {
              step: "Partnerships",
              href: "/partnerships",
              icon: Handshake,
              accent: "text-[#232326] bg-[#EAEAEF]",
              summary: "Brand alignment & editable pitch drafts",
              cta: "Open Outreach",
            },
          ].map((stage) => (
            <Link
              key={stage.step}
              href={stage.href}
              className="group p-4 rounded-xl border border-[#E2E2E8] hover:border-[#232326] bg-[#FFFFFF] transition-colors flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${stage.accent}`}>
                  <stage.icon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-heading text-sm font-bold text-[#232326]">{stage.step}</h3>
                  <p className="text-xs text-[#686872] mt-0.5 leading-snug">{stage.summary}</p>
                </div>
              </div>
              <div className="text-xs font-semibold text-[#232326] group-hover:text-[#B8205A] inline-flex items-center gap-1">
                <span>{stage.cta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Two Real Work Queues: Sessions & Guest Research + Shortlisted Clips */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Available Episode Sessions */}
        <section className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
            <h2 className="font-heading text-base font-bold text-[#232326]">Available Episode Sessions</h2>
            <span className="text-xs font-mono text-[#686872]">{episodes.length} total</span>
          </div>

          {episodes.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm font-medium text-[#232326]">No episode sessions loaded yet.</p>
              <p className="text-xs text-[#686872] max-w-md mx-auto">
                Import a transcript, paste a YouTube link, or open the curated sample episode to try the Cutting Room timeline immediately.
              </p>
              <button
                type="button"
                onClick={async () => {
                  await loadCuratedDemo();
                  router.push("/cutting-room");
                }}
                className="btn-pink px-4 py-2 rounded-xl text-xs"
              >
                Load Sample Episode (Ep. 014)
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E2E8]">
              {episodes.map((ep) => {
                const isSelected = activeEpisode && String(activeEpisode.id) === String(ep.id);
                return (
                  <div key={String(ep.id)} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-[#232326] truncate">{ep.title}</span>
                        {ep.is_sample && <ModeBadge mode="demo" label="Sample" />}
                        {isSelected && (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#232326] text-[#FFFFFF]">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-[#686872]">
                        {ep.guest_name && <span>{ep.guest_name}</span>}
                        <span className="font-mono flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {ep.has_timestamps ? "Timed" : "Untimed"}
                        </span>
                        <span>{(ep.clips_json || []).length} clips</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          selectEpisodeById(ep.id);
                          router.push("/cutting-room");
                        }}
                        className="btn-surface px-3 py-1.5 rounded-lg text-xs"
                      >
                        Open →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Shortlisted Clips & Recent Research */}
        <section className="lg:col-span-5 space-y-6">
          <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
              <h2 className="font-heading text-base font-bold text-[#232326] flex items-center gap-2">
                <BookmarkCheck className="w-4 h-4 text-[#B8205A]" />
                <span>Saved Clip Shortlist</span>
              </h2>
              <span className="text-xs font-mono text-[#686872]">{shortlistCount} saved</span>
            </div>

            {shortlistCount === 0 ? (
              <p className="text-xs text-[#686872] py-4 leading-relaxed">
                No clips shortlisted in the active session yet. Open the Cutting Room to audition moments and shortlist cuts for editing or repurposing.
              </p>
            ) : (
              <ul className="space-y-2">
                {(activeEpisode?.shortlisted_clips_json || []).slice(0, 4).map((clip) => (
                  <li key={clip.id} className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#232326] truncate">{clip.title}</span>
                      {clip.timestamp_start && (
                        <span className="text-[11px] font-mono text-[#686872] shrink-0">
                          {clip.timestamp_start}–{clip.timestamp_end}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#686872] line-clamp-2">{clip.original_excerpt}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
              <h2 className="font-heading text-base font-bold text-[#232326]">Recent Guest Research</h2>
              <Link href="/prepare" className="text-xs text-[#B8205A] font-medium hover:underline">
                Open Prepare →
              </Link>
            </div>

            {reports.length === 0 ? (
              <p className="text-xs text-[#686872] py-4">
                No saved guest dossiers yet. Start in Prepare to gather verified sources and build a question shortlist.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E2E8]">
                {reports.map((rep) => (
                  <li key={rep.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#232326] truncate">
                        {rep.guest?.name || "Guest Dossier"}
                      </div>
                      <div className="text-[11px] text-[#686872] truncate">
                        {rep.guest?.company || rep.status}
                      </div>
                    </div>
                    <ModeBadge mode={rep.execution_mode} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
