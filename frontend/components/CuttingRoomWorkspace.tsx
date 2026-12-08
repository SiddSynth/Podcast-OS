"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Play,
  Pause,
  ExternalLink,
  Bookmark,
  BookmarkCheck,
  Search,
  Copy,
  Check,
  Download,
  AlertCircle,
  ArrowUp,
  Repeat2,
  Scissors,
  SlidersHorizontal,
  FileText,
} from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { apiFetch } from "@/lib/api";
import { ClipCandidate, TranscriptSegment, CURATED_DEMO_EPISODE } from "@/lib/curatedDemo";
import { ModeBadge } from "./ModeBadge";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function formatClock(sec?: number | null): string {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return "Untimed";
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function CuttingRoomWorkspace({ defaultInspectorTab = "package" }: { defaultInspectorTab?: "transcript" | "package" | "shortlist" }) {
  const router = useRouter();
  const {
    activeEpisode,
    setActiveEpisode,
    loadCuratedDemo,
    createEpisodeSession,
    toggleShortlistClip,
    setRepurposeSourceText,
    jumpTarget,
    setJumpTarget,
  } = useEpisode();

  const [inputMode, setInputMode] = useState<"transcript" | "youtube">("transcript");
  const [showIntakeForm, setShowIntakeForm] = useState(false);
  const [titleInput, setTitleInput] = useState("");
  const [transcriptInput, setTranscriptInput] = useState("");
  const [youtubeInput, setYoutubeInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [ytUnavailableInfo, setYtUnavailableInfo] = useState<{
    video_id?: string;
    video_title?: string;
    channel_name?: string;
    youtube_url?: string;
    error?: string;
  } | null>(null);
  const [metadataTopics, setMetadataTopics] = useState<any | null>(null);

  const [clips, setClips] = useState<ClipCandidate[]>([]);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [hasTimestamps, setHasTimestamps] = useState(false);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState<string | null>(null);
  const [executionMode, setExecutionMode] = useState<string>("deterministic");
  const [modeNotice, setModeNotice] = useState<string>("");

  const [selectedClipIdx, setSelectedClipIdx] = useState<number>(0);
  const [activeSegmentIdx, setActiveSegmentIdx] = useState<number>(0);
  const [inspectorTab, setInspectorTab] = useState<"transcript" | "package" | "shortlist">(defaultInspectorTab);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Boundary adjustment state
  const [trimStart, setTrimStart] = useState<string>("");
  const [trimEnd, setTrimEnd] = useState<string>("");
  const [recalculating, setRecalculating] = useState(false);

  // Conversation Search (PodcastGPT) state inside Cutting Room
  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"episode" | "all">("all");
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<any | null>(null);

  // Real YouTube Player state
  const ytPlayerRef = useRef<any>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const [ytPlaying, setYtPlaying] = useState(false);
  const [ytCurrentTime, setYtCurrentTime] = useState(0);

  // Sync workspace state whenever activeEpisode changes
  useEffect(() => {
    if (!activeEpisode) return;
    setClips(activeEpisode.clips_json || []);
    const segs = activeEpisode.segments_json || [];
    setSegments(segs);
    setHasTimestamps(Boolean(activeEpisode.has_timestamps));
    const maxEnd = segs.reduce((acc, s) => Math.max(acc, Number(s.end_sec || s.start_sec || 0)), 0);
    setDurationSec(maxEnd || 300);
    setYoutubeVideoId(activeEpisode.youtube_video_id || null);
    setYoutubeUrl(activeEpisode.youtube_url || null);
    setExecutionMode(activeEpisode.is_sample ? "demo" : activeEpisode.execution_mode || "deterministic");
    setModeNotice(
      activeEpisode.is_sample
        ? "Curated Demo Episode loaded (Ep. 014 — Maya Nair). All timestamps and excerpts are grounded in the sample transcript."
        : ""
    );
    setSelectedClipIdx(0);
    setActiveSegmentIdx(0);
    setYtUnavailableInfo(null);
    setMetadataTopics(null);
  }, [activeEpisode]);

  // Handle jump target from external search or Studio
  useEffect(() => {
    if (!jumpTarget || segments.length === 0) return;
    if (jumpTarget.timestampSec !== null && jumpTarget.timestampSec !== undefined) {
      const idx = segments.findIndex(
        (s) => s.start_sec !== null && s.start_sec !== undefined && Math.abs(s.start_sec - jumpTarget.timestampSec!) < 20
      );
      if (idx >= 0) {
        setActiveSegmentIdx(idx);
        setInspectorTab("transcript");
        seekYouTubeTo(segments[idx].start_sec || 0);
      }
    } else if (jumpTarget.quote) {
      const probe = jumpTarget.quote.slice(0, 40).toLowerCase();
      const idx = segments.findIndex((s) => s.text.toLowerCase().includes(probe));
      if (idx >= 0) {
        setActiveSegmentIdx(idx);
        setInspectorTab("transcript");
      }
    }
    setJumpTarget(null);
  }, [jumpTarget, segments, setJumpTarget]);

  const selectedClip = clips[selectedClipIdx] || null;

  useEffect(() => {
    if (selectedClip && hasTimestamps) {
      setTrimStart(selectedClip.start_sec !== null && selectedClip.start_sec !== undefined ? String(Math.round(selectedClip.start_sec)) : "");
      setTrimEnd(selectedClip.end_sec !== null && selectedClip.end_sec !== undefined ? String(Math.round(selectedClip.end_sec)) : "");
    }
  }, [selectedClip, hasTimestamps]);

  // Initialize real YouTube IFrame API when youtubeVideoId is present
  useEffect(() => {
    if (!youtubeVideoId) {
      if (ytPlayerRef.current && ytPlayerRef.current.destroy) {
        try {
          ytPlayerRef.current.destroy();
        } catch {}
        ytPlayerRef.current = null;
      }
      return;
    }

    let timer: ReturnType<typeof setInterval> | null = null;

    const initPlayer = () => {
      if (!ytContainerRef.current || !window.YT || !window.YT.Player) return;
      if (ytPlayerRef.current && ytPlayerRef.current.loadVideoById) {
        ytPlayerRef.current.loadVideoById(youtubeVideoId);
        return;
      }
      ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
        videoId: youtubeVideoId,
        playerVars: { modestbranding: 1, rel: 0 },
        events: {
          onStateChange: (event: any) => {
            // 1 = PLAYING, 2 = PAUSED
            setYtPlaying(event.data === 1);
          },
        },
      });
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existingScript) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.body.appendChild(tag);
      }
      window.onYouTubeIframeAPIReady = () => initPlayer();
    }

    timer = setInterval(() => {
      if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === "function") {
        try {
          const t = ytPlayerRef.current.getCurrentTime();
          if (typeof t === "number") setYtCurrentTime(t);
        } catch {}
      }
    }, 800);

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [youtubeVideoId]);

  const seekYouTubeTo = (sec: number) => {
    if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === "function") {
      try {
        ytPlayerRef.current.seekTo(sec, true);
        setYtCurrentTime(sec);
      } catch {}
    }
  };

  const toggleYouTubePlay = () => {
    if (!ytPlayerRef.current) return;
    if (ytPlaying && typeof ytPlayerRef.current.pauseVideo === "function") {
      ytPlayerRef.current.pauseVideo();
    } else if (!ytPlaying && typeof ytPlayerRef.current.playVideo === "function") {
      ytPlayerRef.current.playVideo();
    }
  };

  const handleAnalyzeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnalyzing(true);
    setAnalysisError(null);
    setYtUnavailableInfo(null);
    setMetadataTopics(null);

    try {
      const payload =
        inputMode === "youtube"
          ? { youtube_url: youtubeInput.trim(), episode_title: titleInput.trim() || undefined }
          : { transcript_text: transcriptInput.trim(), episode_title: titleInput.trim() || "Transcript Session" };

      const data = await apiFetch<any>("/shorts/find", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (data.transcript_available === false) {
        setYtUnavailableInfo({
          video_id: data.youtube_video_id,
          video_title: data.episode_title,
          channel_name: data.channel_name,
          youtube_url: data.youtube_url,
          error: data.error,
        });
        setClips([]);
        setSegments([]);
        setHasTimestamps(false);
        setYoutubeVideoId(data.youtube_video_id || null);
        setYoutubeUrl(data.youtube_url || null);
        setExecutionMode("unavailable");
        return;
      }

      const nextClips: ClipCandidate[] = data.clips || [];
      const nextSegs: TranscriptSegment[] = data.segments || [];
      setClips(nextClips);
      setSegments(nextSegs);
      setHasTimestamps(Boolean(data.has_timestamps));
      setDurationSec(data.duration_sec || nextSegs.reduce((a, s) => Math.max(a, Number(s.end_sec || s.start_sec || 0)), 0) || 300);
      setYoutubeVideoId(data.youtube_video_id || null);
      setYoutubeUrl(data.youtube_url || null);
      setExecutionMode(data.execution_mode || "deterministic");
      setModeNotice(data.notice || "");
      setSelectedClipIdx(0);
      setActiveSegmentIdx(0);

      // Persist as an active episode session
      try {
        await createEpisodeSession({
          title: data.episode_title || titleInput.trim() || "Cutting Room Session",
          source_type: inputMode,
          youtube_url: data.youtube_url || undefined,
          raw_transcript:
            inputMode === "transcript"
              ? transcriptInput.trim()
              : nextSegs.map((s) => (s.timestamp ? `[${s.timestamp}] ${s.text}` : s.text)).join("\n"),
        });
      } catch {
        setActiveEpisode({
          id: `local-${Date.now()}`,
          title: data.episode_title || titleInput.trim() || "Cutting Room Session",
          source_type: inputMode,
          youtube_url: data.youtube_url || null,
          youtube_video_id: data.youtube_video_id || null,
          raw_transcript: transcriptInput.trim() || null,
          segments_json: nextSegs,
          has_timestamps: Boolean(data.has_timestamps),
          clips_json: nextClips,
          shortlisted_clips_json: [],
          is_sample: false,
          execution_mode: data.execution_mode,
        });
      }
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Could not analyze transcript.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleMetadataBrainstorm = async () => {
    if (!ytUnavailableInfo?.youtube_url) return;
    try {
      const res = await apiFetch<any>("/shorts/brainstorm-topics", {
        method: "POST",
        body: JSON.stringify({ youtube_url: ytUnavailableInfo.youtube_url }),
      });
      setMetadataTopics(res);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Metadata brainstorming failed.");
    }
  };

  const handleRecalculateBoundaries = async () => {
    if (!selectedClip || !hasTimestamps) return;
    const st = Number(trimStart);
    const en = Number(trimEnd);
    if (Number.isNaN(st) || Number.isNaN(en) || en <= st) {
      setAnalysisError("End time must be greater than start time in seconds.");
      return;
    }

    setRecalculating(true);
    setAnalysisError(null);
    const fullRaw =
      activeEpisode?.raw_transcript ||
      segments.map((s) => (s.timestamp ? `[${s.timestamp}] ${s.speaker ? s.speaker + ": " : ""}${s.text}` : s.text)).join("\n");

    try {
      const res = await apiFetch<any>("/shorts/recalculate", {
        method: "POST",
        body: JSON.stringify({
          transcript_text: fullRaw,
          start_sec: st,
          end_sec: en,
          clip_title: selectedClip.title,
        }),
      });
      setClips((prev) =>
        prev.map((c, i) =>
          i === selectedClipIdx
            ? {
                ...c,
                start_sec: res.start_sec,
                end_sec: res.end_sec,
                timestamp_start: res.timestamp_start,
                timestamp_end: res.timestamp_end,
                duration: res.duration,
                duration_sec: res.duration_sec,
                original_excerpt: res.original_excerpt,
                verified_in_transcript: res.verified_in_transcript,
                editing_notes: res.editing_notes,
                srt_content: res.srt_content,
                editorial_assessment: res.editorial_assessment,
              }
            : c
        )
      );
      seekYouTubeTo(st);
    } catch {
      // Offline local boundary slice fallback on existing segments
      const matched = segments.filter(
        (s) => s.start_sec !== null && s.start_sec !== undefined && (s.end_sec || s.start_sec) >= st && s.start_sec <= en
      );
      const excerpt = matched.map((s) => (s.speaker ? `${s.speaker}: ${s.text}` : s.text)).join(" ").trim();
      if (excerpt) {
        setClips((prev) =>
          prev.map((c, i) =>
            i === selectedClipIdx
              ? {
                  ...c,
                  start_sec: st,
                  end_sec: en,
                  timestamp_start: formatClock(st),
                  timestamp_end: formatClock(en),
                  duration: `${Math.round(en - st)}s`,
                  duration_sec: Math.round(en - st),
                  original_excerpt: excerpt,
                }
              : c
          )
        );
      }
    } finally {
      setRecalculating(false);
    }
  };

  const handleConversationSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setSearchResult(null);

    try {
      const res = await apiFetch<any>("/podcastgpt/chat", {
        method: "POST",
        body: JSON.stringify({
          query: searchQuery.trim(),
          episode_title: searchScope === "episode" && activeEpisode ? activeEpisode.title : undefined,
          use_demo: Boolean(activeEpisode?.is_sample),
        }),
      });
      setSearchResult(res);
    } catch {
      // Local transcript search fallback when backend offline
      const qWords = searchQuery.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      const matchedSegs = segments.filter((s) => qWords.some((w) => s.text.toLowerCase().includes(w)));
      if (matchedSegs.length === 0) {
        setSearchResult({
          insufficient_evidence: true,
          execution_mode: "demo",
          answer: `No passages in "${activeEpisode?.title || "the active transcript"}" matched "${searchQuery}".`,
          related_chunks: [],
        });
      } else {
        const best = matchedSegs[0];
        setSearchResult({
          insufficient_evidence: false,
          execution_mode: activeEpisode?.is_sample ? "demo" : "deterministic",
          answer: `Matched passage in ${activeEpisode?.title || "Active Episode"} (${best.speaker || "Speaker"}, ${best.timestamp || "Untimed"}): "${best.text}"`,
          quote: best.text,
          speaker: best.speaker,
          timestamp: best.timestamp,
          start_sec: best.start_sec,
          episode: activeEpisode?.title,
          similarity_score: null,
          related_chunks: matchedSegs.slice(0, 4).map((m) => ({
            quote: m.text,
            speaker: m.speaker,
            timestamp: m.timestamp,
            start_sec: m.start_sec,
            episode: activeEpisode?.title || "Active Episode",
            context: "",
          })),
        });
      }
    } finally {
      setSearching(false);
    }
  };

  const promoteClipToTop = (idx: number) => {
    if (idx === 0) return;
    const copy = [...clips];
    const [picked] = copy.splice(idx, 1);
    copy.unshift(picked);
    setClips(copy);
    setSelectedClipIdx(0);
  };

  const selectClipAndSync = (idx: number) => {
    setSelectedClipIdx(idx);
    const clip = clips[idx];
    if (!clip) return;
    if (typeof clip.start_segment_idx === "number") {
      setActiveSegmentIdx(clip.start_segment_idx);
    }
    if (clip.start_sec !== null && clip.start_sec !== undefined) {
      seekYouTubeTo(clip.start_sec);
    }
  };

  const selectSegmentAndSync = (seg: TranscriptSegment, idx: number) => {
    setActiveSegmentIdx(idx);
    if (seg.start_sec !== null && seg.start_sec !== undefined) {
      seekYouTubeTo(seg.start_sec);
    }
    const matchingClipIdx = clips.findIndex(
      (c) =>
        typeof c.start_segment_idx === "number" &&
        typeof c.end_segment_idx === "number" &&
        idx >= c.start_segment_idx &&
        idx <= c.end_segment_idx
    );
    if (matchingClipIdx >= 0) {
      setSelectedClipIdx(matchingClipIdx);
    }
  };

  const shortlisted = activeEpisode?.shortlisted_clips_json || [];
  const isClipShortlisted = (clip: ClipCandidate) =>
    shortlisted.some((c) => c.id === clip.id && c.original_excerpt === clip.original_excerpt);

  const copyText = (txt: string, key: string) => {
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const exportShortlistMarkdown = () => {
    const list = shortlisted.length > 0 ? shortlisted : selectedClip ? [selectedClip] : [];
    const md = list
      .map(
        (c, i) =>
          `## ${i + 1}. ${c.title}\n` +
          `- **Source:** ${activeEpisode?.title || "Episode"}\n` +
          `- **In/Out:** ${c.timestamp_start ? `${c.timestamp_start} -> ${c.timestamp_end} (${c.duration})` : "Untimed passage"}\n` +
          `- **Suggested Hook:** ${c.suggested_hook}\n` +
          `- **Original Transcript Excerpt:** "${c.original_excerpt}"\n` +
          `- **Editing Notes:** ${c.editing_notes}\n` +
          `- **B-Roll:** ${c.b_roll_suggestions}\n` +
          `- **Thumbnail Text:** ${c.thumbnail_text}\n`
      )
      .join("\n---\n\n");
    copyText(md, "export-md");
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const timelineTotal = useMemo(() => {
    if (!hasTimestamps || segments.length === 0) return 1;
    const maxEnd = segments.reduce((acc, s) => Math.max(acc, Number(s.end_sec || s.start_sec || 0)), 0);
    return Math.max(durationSec, maxEnd, 30);
  }, [hasTimestamps, segments, durationSec]);

  return (
    <div className="space-y-5 pb-12">
      {/* Header + Quick Intake */}
      <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-heading text-2xl font-extrabold text-[#232326]">The Cutting Room</h1>
              <ModeBadge mode={executionMode} />
              {hasTimestamps ? (
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#F3EFFD] text-[#4A3293]">
                  Timed Transcript ({formatClock(timelineTotal)})
                </span>
              ) : (
                segments.length > 0 && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-[#EAEAEF] text-[#686872]">
                    Untimed Text Mode
                  </span>
                )
              )}
            </div>
            <p className="text-xs text-[#686872] mt-1">
              {modeNotice || "Audition transcript passages, inspect verified timestamps, adjust boundaries, and build your editing package."}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowIntakeForm((prev) => !prev)}
              className="btn-surface px-3 py-1.5 rounded-lg text-xs font-medium"
            >
              {showIntakeForm ? "Hide Source Form" : "+ Load / Paste Source"}
            </button>
            <button
              type="button"
              onClick={() => loadCuratedDemo()}
              className="btn-surface px-3 py-1.5 rounded-lg text-xs font-medium"
            >
              Load Curated Demo (Ep. 014)
            </button>
            <button
              type="button"
              onClick={() => {
                setShowIntakeForm(true);
                setInputMode("transcript");
                setTitleInput("Untimed Practice Notes");
                setTranscriptInput(
                  "Host: Why do most podcasters over-edit pauses?\nGuest: Because silence feels terrifying on a timeline even when it gives the listener room to absorb a hard point. Leave a half-second beat after an honest answer instead of cutting every breath."
                );
              }}
              className="btn-surface px-3 py-1.5 rounded-lg text-xs font-medium"
            >
              Try Untimed Text
            </button>
          </div>
        </div>

        {/* Intake Form (visible when empty or explicitly toggled) */}
        {(showIntakeForm || segments.length === 0) && (
        <form onSubmit={handleAnalyzeSubmit} className="pt-3 border-t border-[#E2E2E8] space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <div role="tablist" aria-label="Transcript source mode" className="flex items-center gap-1 border-b border-[#E2E2E8]">
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "transcript"}
                onClick={() => setInputMode("transcript")}
                className={`px-3 py-1.5 text-xs font-medium ${inputMode === "transcript" ? "text-[#232326]" : "text-[#686872]"}`}
              >
                Paste Transcript / SRT / VTT
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === "youtube"}
                onClick={() => setInputMode("youtube")}
                className={`px-3 py-1.5 text-xs font-medium ${inputMode === "youtube" ? "text-[#232326]" : "text-[#686872]"}`}
              >
                YouTube URL (Captions Required)
              </button>
            </div>
          </div>

          {inputMode === "transcript" ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-3">
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Episode title (optional)"
                  aria-label="Episode title"
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs"
                />
              </div>
              <div className="lg:col-span-7">
                <textarea
                  rows={2}
                  value={transcriptInput}
                  onChange={(e) => setTranscriptInput(e.target.value)}
                  placeholder="Paste timestamped ([00:01:12] Speaker: ...) or untimed transcript text..."
                  aria-label="Transcript text"
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs leading-relaxed"
                />
              </div>
              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={analyzing || !transcriptInput.trim()}
                  className="w-full btn-pink py-2.5 px-3 rounded-lg text-xs disabled:opacity-50"
                >
                  {analyzing ? "Analyzing..." : "Analyze Transcript"}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-9">
                <input
                  type="url"
                  value={youtubeInput}
                  onChange={(e) => setYoutubeInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  aria-label="YouTube video URL"
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs font-mono"
                />
              </div>
              <div className="lg:col-span-3">
                <button
                  type="submit"
                  disabled={analyzing || !youtubeInput.trim()}
                  className="w-full btn-pink py-2.5 px-3 rounded-lg text-xs disabled:opacity-50"
                >
                  {analyzing ? "Fetching Captions..." : "Load YouTube Captions"}
                </button>
              </div>
            </div>
          )}
        </form>
        )}

        {analysisError && (
          <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-2">
            <span>{analysisError}</span>
            <button type="button" onClick={() => setAnalysisError(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Honest YouTube Transcript Unavailable Panel */}
        {ytUnavailableInfo && (
          <div className="p-4 rounded-xl bg-[#FFF1EC] border border-[#FFD3C4] space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#A83812] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-[#232326]">
                <p className="font-semibold">
                  No spoken transcript captions could be retrieved for{" "}
                  <span className="underline">{ytUnavailableInfo.video_title || "this video"}</span>.
                </p>
                <p className="text-[#686872]">
                  {ytUnavailableInfo.error} PodcastOS will not fabricate timestamps or spoken quotes from a video title alone.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setInputMode("transcript")}
                className="btn-pink px-3 py-1.5 rounded-lg text-xs"
              >
                Paste or Import Transcript Instead
              </button>
              <button
                type="button"
                onClick={handleMetadataBrainstorm}
                className="btn-surface px-3 py-1.5 rounded-lg text-xs"
              >
                Brainstorm Topics from Metadata (No Timestamps)
              </button>
              {ytUnavailableInfo.youtube_url && (
                <a
                  href={ytUnavailableInfo.youtube_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-[#232326] underline inline-flex items-center gap-1 ml-1"
                >
                  <span>Open Video</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {metadataTopics && (
              <div className="p-3 rounded-lg bg-[#FFFFFF] border border-[#E2E2E8] space-y-1.5 text-xs">
                <div className="font-semibold text-[#A83812]">
                  Metadata-Only Topic Brainstorming (Not Moment Identification)
                </div>
                <p className="text-[11px] text-[#686872]">{metadataTopics.warning}</p>
                <ul className="list-disc pl-4 space-y-1 text-[#232326]">
                  {(metadataTopics.topics || []).map((t: string, i: number) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Empty Workspace Fallback */}
      {segments.length === 0 && !ytUnavailableInfo && (
        <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-10 text-center space-y-3">
          <Scissors className="w-7 h-7 text-[#F43F85] mx-auto" />
          <h2 className="font-heading text-lg font-bold text-[#232326]">The Cutting Room is empty</h2>
          <p className="text-xs text-[#686872] max-w-md mx-auto">
            Paste a transcript above, load a captioned YouTube interview, or open the curated Ep. 014 demo to inspect the synchronized timeline and clip shortlist.
          </p>
          <button
            type="button"
            onClick={() => loadCuratedDemo()}
            className="btn-pink px-4 py-2 rounded-xl text-xs"
          >
            Load Curated Demo (Ep. 014)
          </button>
        </div>
      )}

      {/* Main 4-Region Cutting Room Workspace */}
      {segments.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* LEFT: Suggested Clip Moments */}
            <section className="lg:col-span-3 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-2.5">
                  <h2 className="font-heading text-sm font-bold text-[#232326]">
                    Clip Candidates ({clips.length})
                  </h2>
                  <span className="text-[11px] font-medium text-[#A83812] bg-[#FFF1EC] px-2 py-0.5 rounded">
                    Heuristic Rank
                  </span>
                </div>

                {clips.length === 0 ? (
                  <p className="text-xs text-[#686872] py-6 text-center">No standalone clips identified yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                    {clips.map((clip, idx) => {
                      const active = idx === selectedClipIdx;
                      const saved = isClipShortlisted(clip);
                      return (
                        <div
                          key={clip.id + idx}
                          className={`p-3 rounded-xl border transition-colors ${
                            active
                              ? "border-[#F43F85] bg-[#FDF2F7]/60"
                              : "border-[#E2E2E8] bg-[#F4F4F6]/60 hover:border-[#232326]/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                            <span className="text-[#232326] font-semibold">
                              {clip.timestamp_start
                                ? `${clip.timestamp_start}–${clip.timestamp_end} (${clip.duration})`
                                : "Untimed passage"}
                            </span>
                            <span
                              className="px-1.5 py-0.5 rounded bg-[#FFF1EC] text-[#A83812] font-semibold"
                              title={clip.editorial_assessment?.scoring_note}
                            >
                              {clip.editorial_assessment?.heuristic_score ?? "—"} heuristic
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => selectClipAndSync(idx)}
                            className="w-full text-left mt-1.5 space-y-1"
                          >
                            <div className="font-heading text-xs font-bold text-[#232326] line-clamp-2">
                              {clip.title}
                            </div>
                            <p className="text-[11px] text-[#686872] line-clamp-2">{clip.original_excerpt}</p>
                          </button>

                          <div className="mt-2 pt-2 border-t border-[#E2E2E8] flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => toggleShortlistClip(clip)}
                              className={`text-[11px] font-medium inline-flex items-center gap-1 ${
                                saved ? "text-[#F43F85]" : "text-[#686872] hover:text-[#232326]"
                              }`}
                            >
                              {saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                              <span>{saved ? "Shortlisted" : "Shortlist"}</span>
                            </button>

                            {idx > 0 && (
                              <button
                                type="button"
                                onClick={() => promoteClipToTop(idx)}
                                className="text-[11px] text-[#686872] hover:text-[#232326] inline-flex items-center gap-0.5"
                                title="Override rank: move to #1"
                              >
                                <ArrowUp className="w-3 h-3" />
                                <span>Pin #1</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <p className="text-[11px] text-[#686872] pt-2 border-t border-[#E2E2E8] leading-snug">
                Heuristic scores reflect opening strength &amp; standalone clarity—not predicted views.
              </p>
            </section>

            {/* CENTER: Media Preview or Labelled Storyboard (Graphite #232326 region) */}
            <section className="lg:col-span-5 bg-[#232326] text-[#FFFFFF] rounded-2xl p-5 flex flex-col justify-between space-y-4 border border-[#3B3B42]">
              <div className="flex items-center justify-between gap-2 border-b border-[#3B3B42] pb-3">
                <span className="text-xs font-mono text-[#AD94F5]">
                  {youtubeVideoId ? "SOURCE VIDEO PLAYER" : "TRANSCRIPT STORYBOARD PREVIEW"}
                </span>
                {youtubeUrl ? (
                  <a
                    href={
                      selectedClip?.start_sec
                        ? `${youtubeUrl}${youtubeUrl.includes("?") ? "&" : "?"}t=${Math.floor(selectedClip.start_sec)}s`
                        : youtubeUrl
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-[#FF8257] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open Source Video</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-[11px] font-mono text-[#A1A1AA]">
                    {hasTimestamps && selectedClip?.timestamp_start
                      ? `${selectedClip.timestamp_start} → ${selectedClip.timestamp_end}`
                      : "No video track attached"}
                  </span>
                )}
              </div>

              {youtubeVideoId ? (
                <div className="space-y-3 my-auto">
                  <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-[#3B3B42]">
                    <div ref={ytContainerRef} className="w-full h-full" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleYouTubePlay}
                        className="btn-pink px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"
                      >
                        {ytPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{ytPlaying ? "Pause" : "Play"}</span>
                      </button>
                      {selectedClip?.start_sec !== null && selectedClip?.start_sec !== undefined && (
                        <button
                          type="button"
                          onClick={() => seekYouTubeTo(selectedClip.start_sec!)}
                          className="px-3 py-1.5 rounded-lg bg-[#2D2D32] hover:bg-[#3B3B42] text-xs font-mono"
                        >
                          Jump to {selectedClip.timestamp_start}
                        </button>
                      )}
                    </div>
                    <span className="text-xs font-mono text-[#A1A1AA]">{formatClock(ytCurrentTime)}</span>
                  </div>
                </div>
              ) : (
                <div className="my-auto space-y-4">
                  {selectedClip ? (
                    <div className="p-5 rounded-xl bg-[#2D2D32] border border-[#3B3B42] space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-1 rounded bg-[#FF8257] text-[#232326] text-[11px] font-bold tracking-wide uppercase">
                          {selectedClip.thumbnail_text || "STORYBOARD"}
                        </span>
                        <span className="text-xs font-mono text-[#AD94F5]">
                          {selectedClip.speaker || "Speaker"} •{" "}
                          {selectedClip.timestamp_start
                            ? `${selectedClip.timestamp_start} – ${selectedClip.timestamp_end}`
                            : "Untimed"}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-[#FF8257]">Suggested Opening Hook (Editorial)</div>
                        <p className="font-heading text-base font-bold text-[#FFFFFF] leading-snug">
                          {selectedClip.suggested_hook}
                        </p>
                      </div>

                      <div className="space-y-1.5 pt-3 border-t border-[#3B3B42]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#AD94F5] font-medium">Verbatim Transcript Excerpt</span>
                          {selectedClip.verified_in_transcript && (
                            <span className="font-mono text-[#10B981]">Verified in source</span>
                          )}
                        </div>
                        <blockquote className="text-xs text-[#E4E4E9] leading-relaxed">
                          &ldquo;{selectedClip.original_excerpt}&rdquo;
                        </blockquote>
                      </div>
                    </div>
                  ) : (
                    <div className="p-6 rounded-xl bg-[#2D2D32] text-xs text-[#A1A1AA] text-center">
                      Select a transcript turn below or a clip on the left to preview it here.
                    </div>
                  )}
                </div>
              )}

              {/* Quick Actions Footer */}
              {selectedClip && (
                <div className="pt-3 border-t border-[#3B3B42] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleShortlistClip(selectedClip)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                      isClipShortlisted(selectedClip)
                        ? "bg-[#F43F85] text-[#FFFFFF]"
                        : "bg-[#2D2D32] text-[#FFFFFF] hover:bg-[#3B3B42]"
                    }`}
                  >
                    {isClipShortlisted(selectedClip) ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    <span>{isClipShortlisted(selectedClip) ? "In Shortlist" : "Add to Shortlist"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRepurposeSourceText(selectedClip.original_excerpt);
                      router.push("/repurpose");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] text-[#232326] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#F4F4F6]"
                  >
                    <Repeat2 className="w-3.5 h-3.5 text-[#F43F85]" />
                    <span>Repurpose This Clip →</span>
                  </button>
                </div>
              )}
            </section>

            {/* RIGHT: Transcript, Search & Content Inspector */}
            <section className="lg:col-span-4 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-4 flex flex-col space-y-3">
              {/* Tabs */}
              <div role="tablist" aria-label="Inspector views" className="flex items-center gap-1 border-b border-[#E2E2E8] text-xs">
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === "package"}
                  onClick={() => setInspectorTab("package")}
                  className={`px-3 py-2 font-medium ${inspectorTab === "package" ? "text-[#232326]" : "text-[#686872]"}`}
                >
                  Edit Package
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === "transcript"}
                  onClick={() => setInspectorTab("transcript")}
                  className={`px-3 py-2 font-medium ${inspectorTab === "transcript" ? "text-[#232326]" : "text-[#686872]"}`}
                >
                  Transcript &amp; Search
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === "shortlist"}
                  onClick={() => setInspectorTab("shortlist")}
                  className={`px-3 py-2 font-medium ${inspectorTab === "shortlist" ? "text-[#232326]" : "text-[#686872]"}`}
                >
                  Shortlist ({shortlisted.length})
                </button>
              </div>

              {/* Tab 1: Edit Package */}
              {inspectorTab === "package" && selectedClip && (
                <div className="space-y-3 overflow-y-auto max-h-[380px] pr-1 text-xs">
                  {/* Editorial Assessment */}
                  <div className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#232326]">Editorial Assessment</span>
                      <span className="font-mono font-bold text-[#A83812]">
                        {selectedClip.editorial_assessment?.heuristic_score}/100 (Heuristic)
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedClip.editorial_assessment?.editorial_tags || []).map((tag) => (
                        <span key={tag} className="px-2 py-0.5 rounded bg-[#FFF1EC] text-[#A83812] text-[11px] font-medium">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#686872]">{selectedClip.hook_assessment}</p>
                  </div>

                  {/* Boundary Adjuster (only when timed) */}
                  {hasTimestamps && (
                    <div className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[#232326]">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[#F43F85]" />
                        <span>Adjust Clip Boundaries (seconds)</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 items-center">
                        <input
                          type="number"
                          min={0}
                          value={trimStart}
                          onChange={(e) => setTrimStart(e.target.value)}
                          aria-label="Start seconds"
                          className="px-2 py-1.5 rounded border border-[#E2E2E8] bg-[#FFFFFF] font-mono text-xs"
                        />
                        <input
                          type="number"
                          min={1}
                          value={trimEnd}
                          onChange={(e) => setTrimEnd(e.target.value)}
                          aria-label="End seconds"
                          className="px-2 py-1.5 rounded border border-[#E2E2E8] bg-[#FFFFFF] font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleRecalculateBoundaries}
                          disabled={recalculating}
                          className="btn-graphite py-1.5 px-2 rounded text-[11px]"
                        >
                          {recalculating ? "Updating..." : "Recalculate"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Editing & B-Roll */}
                  <div className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2">
                    <div>
                      <span className="font-semibold text-[#232326] block">Editing Notes</span>
                      <p className="text-[#686872] mt-0.5 leading-relaxed">{selectedClip.editing_notes}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-[#232326] block">B-Roll Suggestions</span>
                      <p className="text-[#686872] mt-0.5 leading-relaxed">{selectedClip.b_roll_suggestions}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-[#232326] block">Why Selected</span>
                      <p className="text-[#686872] mt-0.5">{selectedClip.reason}</p>
                    </div>
                  </div>

                  {/* Alternative Titles & Social Drafts */}
                  <div className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2">
                    <span className="font-semibold text-[#232326] block">Alternative Titles</span>
                    <ul className="space-y-1 text-[#232326]">
                      {(selectedClip.alternative_titles || []).map((t, i) => (
                        <li key={i} className="flex items-center justify-between gap-2">
                          <span>• {t}</span>
                          <button
                            type="button"
                            onClick={() => copyText(t, `alt-${i}`)}
                            className="text-[11px] text-[#F43F85] shrink-0"
                          >
                            {copiedKey === `alt-${i}` ? "Copied" : "Copy"}
                          </button>
                        </li>
                      ))}
                    </ul>
                    {selectedClip.caption_draft && (
                      <div className="pt-2 border-t border-[#E2E2E8]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#232326]">Caption Draft (Editorial)</span>
                          <button
                            type="button"
                            onClick={() => copyText(selectedClip.caption_draft, "cap")}
                            className="text-[11px] text-[#F43F85]"
                          >
                            {copiedKey === "cap" ? "Copied" : "Copy"}
                          </button>
                        </div>
                        <p className="text-[#686872] mt-1">{selectedClip.caption_draft}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 2: Transcript & PodcastGPT Search */}
              {inspectorTab === "transcript" && (
                <div className="space-y-3 overflow-y-auto max-h-[380px] pr-1 text-xs">
                  <form onSubmit={handleConversationSearch} className="space-y-2 p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8]">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#4A3293] flex items-center gap-1">
                        <Search className="w-3.5 h-3.5" />
                        <span>Search Conversation (PodcastGPT)</span>
                      </span>
                      <select
                        value={searchScope}
                        onChange={(e) => setSearchScope(e.target.value as "episode" | "all")}
                        aria-label="Search scope"
                        className="text-[11px] bg-[#FFFFFF] border border-[#E2E2E8] rounded px-1.5 py-0.5"
                      >
                        <option value="all">All indexed</option>
                        <option value="episode">This episode</option>
                      </select>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search exact quotes or topics..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E2E2E8] bg-[#FFFFFF] text-xs"
                      />
                      <button type="submit" disabled={searching} className="btn-pink px-3 py-1.5 rounded-lg text-xs">
                        {searching ? "..." : "Find"}
                      </button>
                    </div>

                    {searchResult && (
                      <div className="pt-2 border-t border-[#E2E2E8] space-y-2">
                        <div className="flex items-center justify-between">
                          <ModeBadge mode={searchResult.execution_mode} />
                          {searchResult.similarity_score !== null && searchResult.similarity_score !== undefined && (
                            <span className="text-[10px] font-mono text-[#686872]">
                              Vector similarity: {searchResult.similarity_score}
                            </span>
                          )}
                        </div>
                        <p className="text-[#232326] leading-relaxed">{searchResult.answer}</p>
                        {(searchResult.related_chunks || []).map((chunk: any, cIdx: number) => (
                          <button
                            key={cIdx}
                            type="button"
                            onClick={() => {
                              const targetIdx = segments.findIndex((s) =>
                                s.text.toLowerCase().includes((chunk.quote || "").slice(0, 35).toLowerCase())
                              );
                              if (targetIdx >= 0) {
                                selectSegmentAndSync(segments[targetIdx], targetIdx);
                              }
                            }}
                            className="w-full text-left p-2 rounded-lg bg-[#FFFFFF] border border-[#E2E2E8] hover:border-[#F43F85] space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px] font-mono text-[#4A3293]">
                              <span className="truncate">{chunk.episode}</span>
                              <span>{chunk.timestamp || "Untimed"}</span>
                            </div>
                            <p className="text-[11px] text-[#232326] line-clamp-2">&ldquo;{chunk.quote}&rdquo;</p>
                          </button>
                        ))}
                      </div>
                    )}
                  </form>

                  {/* Synchronized Transcript Turns */}
                  <div className="space-y-2">
                    {segments.map((seg, idx) => {
                      const isActive = idx === activeSegmentIdx;
                      return (
                        <button
                          key={seg.index ?? idx}
                          type="button"
                          onClick={() => selectSegmentAndSync(seg, idx)}
                          className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                            isActive
                              ? "border-[#F43F85] bg-[#FDF2F7]"
                              : "border-[#E2E2E8] bg-[#FFFFFF] hover:bg-[#F4F4F6]"
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#686872] mb-1">
                            <span className="font-semibold text-[#4A3293]">{seg.speaker || `Turn ${idx + 1}`}</span>
                            <span>{seg.timestamp || "Untimed"}</span>
                          </div>
                          <p className="text-xs text-[#232326] leading-relaxed">{seg.text}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tab 3: Shortlist & Export */}
              {inspectorTab === "shortlist" && (
                <div className="space-y-3 overflow-y-auto max-h-[380px] pr-1 text-xs">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={exportShortlistMarkdown}
                      className="btn-surface px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1"
                    >
                      {copiedKey === "export-md" ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === "export-md" ? "Copied MD" : "Copy Package (MD)"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const list = shortlisted.length > 0 ? shortlisted : selectedClip ? [selectedClip] : [];
                        downloadFile(
                          JSON.stringify({ episode: activeEpisode?.title, clips: list }, null, 2),
                          "cutting-room-package.json",
                          "application/json"
                        );
                      }}
                      className="btn-graphite px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>Export JSON</span>
                    </button>
                    {hasTimestamps && selectedClip?.srt_content ? (
                      <button
                        type="button"
                        onClick={() => downloadFile(selectedClip.srt_content!, `${selectedClip.id}.srt`, "text/plain")}
                        className="btn-pink px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1"
                      >
                        <FileText className="w-3 h-3" />
                        <span>Download .SRT</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#686872] py-1.5">
                        SRT export disabled (no verified timestamps)
                      </span>
                    )}
                  </div>

                  {shortlisted.length === 0 ? (
                    <p className="text-xs text-[#686872] py-6 text-center">
                      No clips shortlisted yet. Click &ldquo;Shortlist&rdquo; on any moment on the left to build your editing package.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {shortlisted.map((c) => (
                        <div key={c.id} className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#232326]">{c.title}</span>
                            <span className="font-mono text-[11px] text-[#686872]">
                              {c.timestamp_start ? `${c.timestamp_start}–${c.timestamp_end}` : "Untimed"}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#686872]">{c.editing_notes}</p>
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRepurposeSourceText(c.original_excerpt);
                                router.push("/repurpose");
                              }}
                              className="text-[11px] font-medium text-[#F43F85] hover:underline"
                            >
                              Send to Repurpose →
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleShortlistClip(c)}
                              className="text-[11px] text-[#686872] hover:text-[#991B1B]"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* BOTTOM: Interactive Episode Transcript Timeline (Graphite #232326) */}
          <section className="bg-[#232326] text-[#FFFFFF] rounded-2xl p-5 border border-[#3B3B42] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="font-heading text-sm font-bold text-[#FFFFFF]">
                  {hasTimestamps ? "Episode Transcript Timeline" : "Ordered Transcript Passage Strip"}
                </h2>
                <span className="text-[11px] font-mono text-[#AD94F5]">
                  {hasTimestamps
                    ? `${segments.length} timed segments • ${formatClock(timelineTotal)} total`
                    : `${segments.length} untimed passages (chronological order only)`}
                </span>
              </div>

              <div className="flex items-center gap-4 text-[11px] text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#FF8257]" />
                  <span>Clip boundary</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#F43F85]" />
                  <span>Selected moment</span>
                </span>
              </div>
            </div>

            {hasTimestamps ? (
              <div className="space-y-2">
                {/* Clip Markers Track */}
                <div className="relative h-7 rounded-lg bg-[#1A1A1D] border border-[#3B3B42] overflow-hidden">
                  {clips.map((clip, cIdx) => {
                    if (clip.start_sec === null || clip.start_sec === undefined) return null;
                    const startPct = Math.max(0, Math.min(98, (clip.start_sec / timelineTotal) * 100));
                    const end = clip.end_sec ?? clip.start_sec + 30;
                    const widthPct = Math.max(3, Math.min(100 - startPct, ((end - clip.start_sec) / timelineTotal) * 100));
                    const isSelected = cIdx === selectedClipIdx;
                    return (
                      <button
                        key={clip.id + cIdx}
                        type="button"
                        onClick={() => selectClipAndSync(cIdx)}
                        style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                        title={`${clip.title} (${clip.timestamp_start}–${clip.timestamp_end})`}
                        className={`absolute top-1 bottom-1 rounded text-[10px] font-mono px-1.5 truncate text-left transition-colors ${
                          isSelected
                            ? "bg-[#F43F85] text-[#FFFFFF] font-semibold z-10"
                            : "bg-[#FF8257]/85 text-[#232326] font-medium hover:bg-[#FF8257]"
                        }`}
                      >
                        {clip.timestamp_start} {clip.title}
                      </button>
                    );
                  })}
                </div>

                {/* Transcript Segments Proportional Track */}
                <div className="relative h-9 rounded-lg bg-[#2D2D32] border border-[#3B3B42] overflow-hidden flex">
                  {segments.map((seg, idx) => {
                    const segStart = seg.start_sec ?? 0;
                    const segEnd = seg.end_sec ?? segStart + 10;
                    const widthPct = Math.max(2, ((segEnd - segStart) / timelineTotal) * 100);
                    const isActive = idx === activeSegmentIdx;
                    return (
                      <button
                        key={seg.index ?? idx}
                        type="button"
                        onClick={() => selectSegmentAndSync(seg, idx)}
                        style={{ width: `${widthPct}%` }}
                        title={`${seg.timestamp || ""} ${seg.speaker ? seg.speaker + ": " : ""}${seg.text.slice(0, 80)}`}
                        className={`h-full border-r border-[#232326] px-1.5 text-[10px] font-mono truncate text-left transition-colors ${
                          isActive
                            ? "bg-[#AD94F5] text-[#232326] font-bold"
                            : "text-[#D4D4DC] hover:bg-[#3B3B42]"
                        }`}
                      >
                        {seg.timestamp}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Honest Untimed Passage Strip */
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {segments.map((seg, idx) => {
                  const isActive = idx === activeSegmentIdx;
                  return (
                    <button
                      key={seg.index ?? idx}
                      type="button"
                      onClick={() => selectSegmentAndSync(seg, idx)}
                      className={`px-3 py-2 rounded-lg text-xs text-left shrink-0 max-w-[220px] border transition-colors ${
                        isActive
                          ? "bg-[#F43F85] border-[#F43F85] text-[#FFFFFF]"
                          : "bg-[#2D2D32] border-[#3B3B42] text-[#E4E4E9] hover:border-[#AD94F5]"
                      }`}
                    >
                      <div className="text-[10px] font-mono opacity-80">
                        Passage {idx + 1} {seg.speaker ? `• ${seg.speaker}` : ""}
                      </div>
                      <div className="truncate mt-0.5">{seg.text}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
