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
  Download,
  AlertCircle,
  ArrowUp,
  Repeat2,
  Plus,
  PanelLeft,
  ChevronDown,
  SlidersHorizontal,
  FileText,
} from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { apiFetch } from "@/lib/api";
import { ClipCandidate, TranscriptSegment, sameClipSelection } from "@/lib/curatedDemo";
import { LocalAudioPreview } from "./LocalAudioPreview";
import { handleTabKeys, TabPanels, tabProps } from "@/lib/tabKeyboard";

interface YouTubePlayer {
  destroy(): void;
  getCurrentTime(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  pauseVideo(): void;
  playVideo(): void;
}

interface MetadataTopics {
  warning?: string;
  topics: string[];
}

interface SourceHit {
  quote: string;
  episode: string;
  episode_id?: number | string;
  document_id?: number;
  cue_id?: string;
  timestamp?: string | null;
}

interface SearchResult {
  execution_mode: string;
  similarity_score?: number;
  answer: string;
  related_chunks: SourceHit[];
}

declare global {
  interface Window {
    YT?: { Player: new (element: HTMLElement, options: object) => YouTubePlayer };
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

function describeCut(clip: ClipCandidate): string {
  if (!clip.timestamp_start) return "Untimed passage";
  const start = formatCueClock(clip.start_sec, clip.timestamp_start);
  if (!clip.timestamp_end) return start + " (start only)";
  const end = clip.editorial_assessment?.timing_verified ? "" : " (estimated end)";
  return start + " → " + formatCueClock(clip.end_sec, clip.timestamp_end) + end;
}

function formatCueClock(seconds?: number | null, fallback?: string | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return fallback || "Untimed";
  const millis = Math.max(0, Math.round(seconds * 1000));
  const fraction = millis % 1000;
  return formatClock(millis / 1000) + (fraction ? "." + String(fraction).padStart(3, "0") : "");
}

function placeTimelineCues(cues: TranscriptSegment[]) {
  const ends: number[] = [];
  const placements: { cue: TranscriptSegment; index: number; lane: number }[] = [];
  cues.forEach((cue, index) => {
    if (cue.start_sec == null) return;
    const start = cue.start_sec;
    let lane = ends.findIndex((end) => end <= start);
    if (lane < 0) lane = ends.length;
    ends[lane] = cue.end_sec ?? start;
    placements.push({ cue, index, lane });
  });
  return { placements, lanes: ends.length };
}

export function CuttingRoomWorkspace({ defaultInspectorTab = "package" }: { defaultInspectorTab?: "transcript" | "package" | "shortlist" }) {
  const { activeEpisode } = useEpisode();
  return <CuttingRoomEditor key={activeEpisode?.id ?? "empty"} defaultInspectorTab={defaultInspectorTab} />;
}

function CuttingRoomEditor({ defaultInspectorTab }: { defaultInspectorTab: "transcript" | "package" | "shortlist" }) {
  const router = useRouter();
  const {
    activeEpisode,
    episodes,
    health,
    loadCuratedDemo,
    createEpisodeSession,
    selectEpisodeById,
    toggleShortlistClip,
    setRepurposeSourceText,
    jumpTarget,
    setJumpTarget,
  } = useEpisode();

  const privateMode = health.runtime === "private" && health.reachable;
  const [shortlistBusy, setShortlistBusy] = useState(false);
  const [shortlistNotice, setShortlistNotice] = useState("");
  const shortlistTabRef = useRef<HTMLButtonElement>(null);
  const [inputMode, setInputMode] = useState<"transcript" | "youtube">("transcript");
  const [showIntakeForm, setShowIntakeForm] = useState<boolean | null>(null);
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
  const [metadataTopics, setMetadataTopics] = useState<MetadataTopics | null>(null);
  const [brainstorming, setBrainstorming] = useState(false);

  const [clips, setClips] = useState<ClipCandidate[]>([]);
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [hasTimestamps, setHasTimestamps] = useState(false);
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState<string | null>(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [audioSeek, setAudioSeek] = useState<{ seconds: number }>();
  const inspectorRef = useRef<HTMLElement>(null);
  const mobileClipRef = useRef<HTMLButtonElement>(null);
  const libraryToggleRef = useRef<HTMLButtonElement>(null);
  const libraryCloseRef = useRef<HTMLButtonElement>(null);
  const cueRefs = useRef(new Map<number, HTMLButtonElement>());

  const [selectedClipIdx, setSelectedClipIdx] = useState<number>(0);
  const [activeSegmentIdx, setActiveSegmentIdx] = useState<number>(0);
  const [inspectorTab, setInspectorTab] = useState<"package" | "shortlist">(defaultInspectorTab === "shortlist" ? "shortlist" : "package");

  // Boundary adjustment state
  const [trimStart, setTrimStart] = useState<string>("");
  const [trimEnd, setTrimEnd] = useState<string>("");
  const [recalculating, setRecalculating] = useState(false);

  // Conversation Search (PodcastGPT) state inside Cutting Room
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"episode" | "all">("all");
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null);

  // Real YouTube Player state
  const ytPlayerRef = useRef<YouTubePlayer | null>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const [ytOpen, setYtOpen] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [ytError, setYtError] = useState("");
  const [ytPlaying, setYtPlaying] = useState(false);
  const [ytCurrentTime, setYtCurrentTime] = useState(0);

  const sourceIdentity = useRef<{ id: string | number; text?: string | null } | null>(null);
  // Refresh the editor when the source changes. Saving a shortlist preserves the current cut.
  useEffect(() => {
    if (!activeEpisode) {
      sourceIdentity.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear the editable workspace after the selected source is removed.
      setClips([]);
      setSegments([]);
      setHasTimestamps(false);
      setYoutubeVideoId(null);
      setYoutubeUrl(null);
      return;
    }
    if (sourceIdentity.current?.id === activeEpisode.id && sourceIdentity.current.text === activeEpisode.raw_transcript) return;
    sourceIdentity.current = { id: activeEpisode.id, text: activeEpisode.raw_transcript };
    setClips(activeEpisode.clips_json || []);
    const segs = activeEpisode.segments_json || [];
    setSegments(segs);
    setHasTimestamps(Boolean(activeEpisode.has_timestamps));
    setYoutubeVideoId(activeEpisode.youtube_video_id || null);
    setYoutubeUrl(activeEpisode.youtube_url || null);
    setSelectedClipIdx(0);
    setActiveSegmentIdx(activeEpisode.clips_json?.[0]?.start_segment_idx ?? 0);
    setYtUnavailableInfo(null);
    setMetadataTopics(null);
  }, [activeEpisode]);

  // Handle jump target from external search or Studio
  useEffect(() => {
    const current = activeEpisode?.segments_json;
    if (!jumpTarget || !current?.length) return;
    if (jumpTarget.episodeId && jumpTarget.episodeId !== activeEpisode?.id) return;
    const index = current.findIndex((cue) => {
      if (jumpTarget.cueId) return cue.cue_id === jumpTarget.cueId;
      if (jumpTarget.timestampSec != null) return cue.start_sec === jumpTarget.timestampSec;
      return Boolean(jumpTarget.quote && cue.text.toLowerCase().includes(jumpTarget.quote.slice(0, 40).toLowerCase()));
    });
    if (index >= 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume the pending jump against the newly selected episode.
      setActiveSegmentIdx(index);
      requestAnimationFrame(() => cueRefs.current.get(index)?.scrollIntoView({ block: "nearest" }));
      if (current[index].start_sec != null) ytPlayerRef.current?.seekTo(current[index].start_sec, true);
    }
    setJumpTarget(null);
  }, [jumpTarget, activeEpisode, setJumpTarget]);

  const selectedClip = clips[selectedClipIdx] || null;

  useEffect(() => {
    if (selectedClip && hasTimestamps) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Load editable bounds when the selected clip changes.
      setTrimStart(selectedClip.start_sec !== null && selectedClip.start_sec !== undefined ? String(selectedClip.start_sec) : "");
      setTrimEnd(selectedClip.end_sec !== null && selectedClip.end_sec !== undefined ? String(selectedClip.end_sec) : "");
    }
  }, [selectedClip, hasTimestamps]);

  // The storyboard stays local until the operator explicitly opens the embed.
  useEffect(() => {
    const host = ytContainerRef.current;
    if (!ytOpen || !youtubeVideoId || !host) return;
    let disposed = false;
    const previousReady = window.onYouTubeIframeAPIReady;
    const src = "https://www.youtube.com/iframe_api";
    let script = document.querySelector<HTMLScriptElement>('script[src="' + src + '"]');
    const slot = document.createElement("div");
    host.append(slot);

    const failed = () => {
      if (disposed) return;
      setYtReady(false);
      setYtError("The embedded video is unavailable. Open the source video or keep using the storyboard.");
      setYtOpen(false);
      if (!window.YT?.Player) script?.remove();
    };
    const watchdog = setTimeout(failed, 10000);
    const initialize = () => {
      if (disposed || !window.YT?.Player || ytPlayerRef.current) return;
      try {
        ytPlayerRef.current = new window.YT.Player(slot, {
          width: "100%", height: "100%", videoId: youtubeVideoId,
          playerVars: { origin: window.location.origin, playsinline: 1, rel: 0 },
          events: {
            onReady: () => {
              clearTimeout(watchdog);
              if (!disposed) setYtReady(true);
            },
            onError: failed,
            onStateChange: (event: { data: number }) => { if (!disposed) setYtPlaying(event.data === 1); },
          },
        });
      } catch {
        failed();
      }
    };

    if (window.YT?.Player) {
      initialize();
    } else {
      window.onYouTubeIframeAPIReady = initialize;
      if (!script) {
        script = document.createElement("script");
        script.src = src;
        script.async = true;
        document.head.append(script);
      }
      script.addEventListener("error", failed);
    }

    const interval = setInterval(() => {
      const time = ytPlayerRef.current?.getCurrentTime?.();
      if (typeof time === "number") setYtCurrentTime(time);
    }, 800);
    return () => {
      disposed = true;
      clearTimeout(watchdog);
      clearInterval(interval);
      script?.removeEventListener("error", failed);
      if (window.onYouTubeIframeAPIReady === initialize) window.onYouTubeIframeAPIReady = previousReady;
      const player = ytPlayerRef.current;
      ytPlayerRef.current = null;
      try {
        player?.destroy();
      } finally {
        host.replaceChildren();
      }
    };
  }, [youtubeVideoId, ytOpen]);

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
      await createEpisodeSession({
        title: titleInput.trim() || "Untitled Episode",
        source_type: inputMode,
        youtube_url: inputMode === "youtube" ? youtubeInput.trim() : undefined,
        raw_transcript: inputMode === "transcript" ? transcriptInput.trim() : undefined,
      });
      setShowIntakeForm(false);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Could not import this episode.");
      if (inputMode === "youtube") setYtUnavailableInfo({ youtube_url: youtubeInput.trim() });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleMetadataBrainstorm = async () => {
    if (!ytUnavailableInfo?.youtube_url) return;
    setBrainstorming(true);
    setAnalysisError(null);
    try {
      const res = await apiFetch<MetadataTopics>("/shorts/brainstorm-topics", {
        method: "POST",
        body: JSON.stringify({ youtube_url: ytUnavailableInfo.youtube_url }),
      });
      setMetadataTopics(res);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Metadata brainstorming failed.");
    } finally {
      setBrainstorming(false);
    }
  };

  const handleRecalculateBoundaries = async () => {
    if (!selectedClip || !hasTimestamps) return;
    const st = Number(trimStart);
    const en = Number(trimEnd);
    if (!trimStart || !trimEnd || !Number.isFinite(st) || !Number.isFinite(en) || en <= st) {
      setAnalysisError("End time must be greater than start time in seconds.");
      return;
    }

    setRecalculating(true);
    setAnalysisError(null);
    const fullRaw =
      activeEpisode?.raw_transcript ||
      segments.map((s) => (s.timestamp ? `[${s.timestamp}] ${s.speaker ? s.speaker + ": " : ""}${s.text}` : s.text)).join("\n");

    try {
      const res = await apiFetch<Partial<ClipCandidate>>("/shorts/recalculate", {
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
                ...res,
                suggested_hook: "",
                alternative_titles: [],
                caption_draft: "",
                social_copy: {},
              }
            : c
        )
      );
      seekSourceTo(st);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "The clip range could not be updated.");
    } finally {
      setRecalculating(false);
    }
  };

  const handleConversationSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setAnalysisError(null);
    setSearching(true);
    setSearchResult(null);

    try {
      const res = await apiFetch<SearchResult>("/podcastgpt/chat", {
        method: "POST",
        body: JSON.stringify({
          query: searchQuery.trim(),
          episode_id: searchScope === "episode" && typeof activeEpisode?.id === "number" ? activeEpisode.id : undefined,
          use_demo: health.runtime === "public-demo" || (searchScope === "episode" && typeof activeEpisode?.id === "string"),
        }),
      });
      setSearchResult(res);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Search failed. Try again.");
    } finally {
      setSearching(false);
    }
  };

  const seekSourceTo = (seconds: number) => {
    seekYouTubeTo(seconds);
    setAudioSeek({ seconds });
  };

  const selectClipAndSync = (idx: number) => {
    setSelectedClipIdx(idx);
    const clip = clips[idx];
    if (!clip) return;
    if (typeof clip.start_segment_idx === "number") {
      setActiveSegmentIdx(clip.start_segment_idx);
      cueRefs.current.get(clip.start_segment_idx)?.scrollIntoView({ block: "nearest" });
    }
    if (clip.start_sec !== null && clip.start_sec !== undefined) {
      seekSourceTo(clip.start_sec);
    }
  };

  const promoteClipToTop = (idx: number) => {
    selectClipAndSync(idx);
    setClips([clips[idx], ...clips.slice(0, idx), ...clips.slice(idx + 1)]);
    setSelectedClipIdx(0);
  };

  const selectSegmentAndSync = (seg: TranscriptSegment, idx: number) => {
    setActiveSegmentIdx(idx);
    if (seg.start_sec !== null && seg.start_sec !== undefined) {
      seekSourceTo(seg.start_sec);
    }
    const matchingClipIdx = clips.findIndex((clip) => seg.cue_id && clip.cue_ids?.includes(seg.cue_id));
    setSelectedClipIdx(matchingClipIdx);
  };

  const shortlisted = activeEpisode?.shortlisted_clips_json || [];
  const isClipShortlisted = (clip: ClipCandidate) =>
    shortlisted.some((candidate) => sameClipSelection(candidate, clip));

  const copyText = async (txt: string, key: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setAnalysisError("Clipboard unavailable. Download the package or copy the text manually.");
    }
  };

  const saveShortlist = async (clip: ClipCandidate, removeButton?: HTMLButtonElement) => {
    if (shortlistBusy) return;
    const removing = isClipShortlisted(clip);
    const wasFocused = removeButton === document.activeElement;
    setShortlistBusy(true);
    setShortlistNotice("");
    setAnalysisError(null);
    try {
      await toggleShortlistClip(clip);
      if (removing && wasFocused && (document.activeElement === removeButton || document.activeElement === document.body)) {
        shortlistTabRef.current?.focus();
      }
      setShortlistNotice(removing ? "Clip removed from shortlist." : "Clip added to shortlist.");
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Could not save the shortlist.");
    } finally {
      setShortlistBusy(false);
    }
  };

  const exportShortlistMarkdown = () => {
    const list = shortlisted.length > 0 ? shortlisted : selectedClip ? [selectedClip] : [];
    const md = list
      .map(
        (c, i) =>
          `## ${i + 1}. ${c.title}\n` +
          `- **Source:** ${activeEpisode?.title || "Episode"}\n` +
          `- **In/Out:** ${describeCut(c)}\n` +
          `- **Source cues:** ${c.cue_ids?.join(", ") || "Unavailable"}\n` +
          `- **Suggested Hook:** ${c.suggested_hook}\n` +
          `- **Original Transcript Excerpt:** "${c.original_excerpt}"\n` +
          `- **Editing Notes:** ${c.editing_notes}\n` +
          `- **B-Roll:** ${c.b_roll_suggestions}\n` +
          `- **Thumbnail Text:** ${c.thumbnail_text}\n`
      )
      .join("\n---\n\n");
    downloadFile(md, "cutting-room-package.md", "text/markdown");
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    if (filename.endsWith(".srt")) setShortlistNotice("SRT download started.");
    URL.revokeObjectURL(url);
  };

  const latestSourceTime = useMemo(() => segments.reduce(
    (latest, cue) => Math.max(latest, cue.end_sec ?? cue.start_sec ?? 0), 0
  ), [segments]);
  const timelineTotal = Math.max(latestSourceTime, 1);
  const { placements, lanes } = useMemo(() => placeTimelineCues(segments), [segments]);
  const percent = (seconds: number) => (seconds / timelineTotal) * 100;

  const sourceCue = segments[activeSegmentIdx];
  const intakeOpen = privateMode && (showIntakeForm ?? segments.length === 0);
  const selectedQuote = selectedClip?.original_excerpt || sourceCue?.text;
  const openInspector = () => {
    setShowLibrary(false);
    setShowInspector(true);
    requestAnimationFrame(() => inspectorRef.current?.focus());
  };
  const closeInspector = () => {
    setShowInspector(false);
    mobileClipRef.current?.focus();
  };
  const closeLibrary = () => {
    setShowLibrary(false);
    libraryToggleRef.current?.focus();
  };
  const saveButton = selectedClip && (
    <button type="button" className="editor-primary" aria-disabled={shortlistBusy}
      onClick={() => saveShortlist(selectedClip)}>
      {isClipShortlisted(selectedClip) ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
      {isClipShortlisted(selectedClip) ? "In Shortlist" : "Add to Shortlist"}
    </button>
  );

  return (
    <div className="episode-editor" data-ui>
      <header className="editor-heading">
        <div><h1>The Cutting Room</h1><p>{activeEpisode?.title ?? "Open or import an episode"}</p></div>
        <div className="editor-heading-actions">
          <button type="button" ref={libraryToggleRef} className="editor-control editor-library-toggle"
            aria-controls="episode-library" aria-expanded={showLibrary} onClick={() => {
              if (showLibrary) return closeLibrary();
              setShowInspector(false);
              setShowLibrary(true);
              requestAnimationFrame(() => libraryCloseRef.current?.focus());
            }}>
            <PanelLeft size={16} /> Episodes &amp; clips
          </button>
          <button type="button" disabled={!privateMode} className="editor-control"
            aria-expanded={intakeOpen}
            onClick={() => setShowIntakeForm(!intakeOpen)}>
            {!intakeOpen && <Plus size={16} />}
            {intakeOpen ? "Hide Source Form" : "Load / Paste Source"}
          </button>
        </div>
      </header>
        {/* Intake Form (visible when empty or explicitly toggled) */}
        {intakeOpen && (
        <form onSubmit={handleAnalyzeSubmit} className="source-form space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <div role="tablist" onKeyDown={handleTabKeys} aria-label="Transcript source mode" className="flex items-center gap-1 border-b border-[var(--editor-line)]">
              <button
                type="button"
                {...tabProps("transcript-mode", "transcript", inputMode)}
                onClick={() => setInputMode("transcript")}
                className={`px-3 py-1.5 text-xs font-medium ${inputMode === "transcript" ? "text-[var(--editor-ink)]" : "text-[var(--editor-muted)]"}`}
              >
                Paste Transcript / SRT / VTT
              </button>
              <button
                type="button"
                {...tabProps("transcript-mode", "youtube", inputMode)}
                onClick={() => setInputMode("youtube")}
                className={`px-3 py-1.5 text-xs font-medium ${inputMode === "youtube" ? "text-[var(--editor-ink)]" : "text-[var(--editor-muted)]"}`}
              >
                YouTube URL (Captions Required)
              </button>
            </div>
          </div>

          <TabPanels group="transcript-mode" tabs={["transcript", "youtube"]} selected={inputMode}>
          {inputMode === "transcript" ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-3">
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Episode title (optional)"
                  aria-label="Episode title"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-field)] text-xs"
                />
              </div>
              <div className="lg:col-span-7">
                <textarea
                  rows={2}
                  value={transcriptInput}
                  onChange={(e) => setTranscriptInput(e.target.value)}
                  placeholder="Paste timestamped ([00:01:12] Speaker: ...) or untimed transcript text..."
                  aria-label="Transcript text"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-field)] text-xs leading-relaxed"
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
                  className="w-full px-3 py-2 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-field)] text-xs font-mono"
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
          </TabPanels>
        </form>
        )}

        {analysisError && (
          <div role="alert" className="p-3 rounded-xl bg-[var(--editor-tint)] border border-[var(--editor-line)] text-xs text-[var(--editor-accent)] flex items-center justify-between gap-2">
            <span>{analysisError}</span>
            <button type="button" onClick={() => setAnalysisError(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Honest YouTube Transcript Unavailable Panel */}
        {ytUnavailableInfo && (
          <div className="p-4 rounded-xl bg-[var(--editor-field)] border border-[var(--editor-line)] space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[var(--editor-accent)] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-[var(--editor-ink)]">
                <p className="font-semibold">
                  No spoken transcript captions could be retrieved for{" "}
                  <span className="underline">{ytUnavailableInfo.video_title || "this video"}</span>.
                </p>
                <p className="text-[var(--editor-muted)]">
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
                disabled={brainstorming}
                onClick={handleMetadataBrainstorm}
                className="btn-surface px-3 py-1.5 rounded-lg text-xs"
              >
                {brainstorming ? "Checking video metadata…" : "Brainstorm Topics from Metadata (No Timestamps)"}
              </button>
              {ytUnavailableInfo.youtube_url && (
                <a
                  href={ytUnavailableInfo.youtube_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-[var(--editor-ink)] underline inline-flex items-center gap-1 ml-1"
                >
                  <span>Open Video</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {metadataTopics && (
              <div className="p-3 rounded-lg bg-[var(--editor-paper)] border border-[var(--editor-line)] space-y-1.5 text-xs">
                <div className="font-semibold text-[var(--editor-accent)]">
                  Metadata-Only Topic Brainstorming (Not Moment Identification)
                </div>
                <p className="text-[11px] text-[var(--editor-muted)]">{metadataTopics.warning}</p>
                <ul className="list-disc pl-4 space-y-1 text-[var(--editor-ink)]">
                  {(metadataTopics.topics || []).map((t: string, i: number) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      <div className="editor-grid">
        <aside id="episode-library" className="editor-library" data-open={showLibrary} aria-label="Episode library"
          onKeyDown={(event) => { if (showLibrary && event.key === "Escape") closeLibrary(); }}>
          <div className="editor-pane-heading">
            <h2>Episodes</h2><span>{episodes.length}</span>
            <button type="button" ref={libraryCloseRef} className="editor-text-action editor-library-close"
              onClick={closeLibrary}>Close episodes</button>
          </div>
          <ul className="episode-list">
            {episodes.map((episode) => (
              <li key={episode.id}>
                <button type="button" className="episode-list-row"
                  aria-current={episode.id === activeEpisode?.id ? "true" : undefined}
                  onClick={() => { selectEpisodeById(episode.id); setShowLibrary(false); }}>
                  <FileText size={15} />
                  <span>{episode.title}{episode.is_sample && <small>Fictional sample</small>}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="editor-library-actions">
            <button type="button" className="editor-control" onClick={() => loadCuratedDemo()}>Load Curated Demo</button>
            <button type="button" className="editor-text-action" disabled={!privateMode} onClick={() => {
              setShowIntakeForm(true);
              setInputMode("transcript");
              setTitleInput("Untimed Practice Notes");
              setTranscriptInput("Host: Why do most podcasters over-edit pauses?\nGuest: Silence gives the listener room to absorb a hard point. Leave a beat after an honest answer instead of cutting every breath.");
              if (showLibrary) closeLibrary();
            }}>Try Untimed Text</button>
          </div>
          {clips.length > 0 && (
            <section aria-label="Clip candidates" className="editor-suggestions">
              <div className="editor-pane-heading"><h2>Suggested clips</h2><span>{clips.length}</span></div>
              <ul>
                {clips.map((clip, index) => (
                  <li className="suggested-clip" data-selected={index === selectedClipIdx} key={JSON.stringify([clip.id, clip.start_sec, clip.end_sec])}>
                    <button type="button" className="suggested-quote" aria-pressed={index === selectedClipIdx}
                      onClick={() => { selectClipAndSync(index); if (showLibrary) closeLibrary(); }}
                      title={clip.original_excerpt}>
                      <span className="editor-time">{describeCut(clip)}</span>
                      <strong>{clip.title}</strong>
                      <span className="suggested-excerpt">“{clip.original_excerpt}”</span>
                    </button>
                    {index > 0 && <button type="button" className="editor-text-action pin-clip" aria-label="Pin #1"
                      title="Move to top" onClick={() => promoteClipToTop(index)}><ArrowUp size={14} /></button>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
        <section className="editor-transcript" aria-labelledby="transcript-heading">
          <div className="editor-pane-heading">
            <h2 id="transcript-heading">Transcript</h2>
            <span>{segments.length} {segments.length === 1 ? "cue" : "cues"}{hasTimestamps && <> · <time>{formatClock(latestSourceTime)}</time></>}</span>
          </div>
          {segments.length ? (
            <>
                  <form onSubmit={handleConversationSearch} className="editor-search">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--editor-ink)] flex items-center gap-1">
                        <Search className="w-3.5 h-3.5" />
                        <span>Search transcript</span>
                      </span>
                      <select
                        value={searchScope}
                        onChange={(e) => setSearchScope(e.target.value as "episode" | "all")}
                        aria-label="Search scope"
                        className="text-[11px] bg-[var(--editor-paper)] border border-[var(--editor-line)] rounded px-1.5 py-0.5"
                      >
                        <option value="all">All workspace sources</option>
                        <option value="episode">This episode</option>
                      </select>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search exact quotes or topics..."
                        aria-label="Search transcript passages"
                        maxLength={300}
                        className="min-w-0 flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--editor-line)] bg-[var(--editor-paper)] text-xs"
                      />
                      <button type="submit" disabled={searching} className="btn-pink px-3 py-1.5 rounded-lg text-xs">
                        {searching ? "..." : "Find"}
                      </button>
                    </div>

                    {searchResult && (
                      <div className="pt-2 border-t border-[var(--editor-line)] space-y-2">
                        <div className="flex items-center justify-between">
                          {searchResult.similarity_score !== null && searchResult.similarity_score !== undefined && (
                            <span className="text-[10px] font-mono text-[var(--editor-muted)]">
                              Search term coverage: {searchResult.similarity_score}
                            </span>
                          )}
                        </div>
                        <p className="text-[var(--editor-ink)] leading-relaxed">{searchResult.answer}</p>
                        {(searchResult.related_chunks || []).map((chunk, cIdx) => (
                          <button
                            key={cIdx}
                            type="button"
                            onClick={() => {
                              if (chunk.document_id) {
                                router.push("/kb?document=" + encodeURIComponent(chunk.document_id));
                              } else if (chunk.episode_id === activeEpisode?.id) {
                                const index = segments.findIndex((cue) => cue.cue_id === chunk.cue_id);
                                if (index >= 0) {
                                selectSegmentAndSync(segments[index], index);
                                const row = cueRefs.current.get(index);
                                row?.focus({ preventScroll: true });
                                row?.scrollIntoView({ block: "nearest" });
                              }
                              } else if (chunk.episode_id) {
                                setJumpTarget({ episodeId: chunk.episode_id, cueId: chunk.cue_id });
                                selectEpisodeById(chunk.episode_id);
                              }
                            }}
                            className="w-full text-left p-2 rounded-lg bg-[var(--editor-paper)] border border-[var(--editor-line)] hover:border-[var(--editor-accent)] space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--editor-ink)]">
                              <span className="truncate">{chunk.episode}</span>
                              <span>{chunk.timestamp || "Untimed"}</span>
                            </div>
                            <p className="text-[11px] text-[var(--editor-ink)] line-clamp-2">&ldquo;{chunk.quote}&rdquo;</p>
                          </button>
                        ))}
                      </div>
                    )}
                  </form>
              {youtubeVideoId ? (
                <section className="editor-media" aria-label="Source video">
                  {youtubeUrl && <a className="editor-text-action" href={youtubeUrl} target="_blank" rel="noreferrer">Open Source Video <ExternalLink size={13} /></a>}
                <div className="space-y-2">
                  <button type="button" className="btn-surface rounded-lg px-3 py-2 text-xs"
                    aria-expanded={ytOpen}
                    onClick={() => {
                      if (ytOpen) {
                        setYtOpen(false);
                        return;
                      }
                      setYtError("");
                      setYtReady(false);
                      setYtPlaying(false);
                      setYtCurrentTime(0);
                      setYtOpen(true);
                    }}>
                    {ytOpen ? "Close player" : "Load YouTube player"}
                  </button>
                  {!ytOpen && <p className="text-xs text-[var(--editor-ink)]">Opening the player connects this browser to YouTube.</p>}
                  {ytError && <p role="alert" className="text-xs text-[var(--editor-highlight)]">{ytError}</p>}
                </div>
              {ytOpen && (
                <div className="space-y-3 my-auto">
                  {!ytReady && <p role="status" className="text-xs">Connecting to YouTube…</p>}
                  <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-[var(--editor-line)]">
                    <div ref={ytContainerRef} className="w-full h-full" />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleYouTubePlay}
                        disabled={!ytReady}
                        className="btn-pink px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"
                      >
                        {ytPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{ytPlaying ? "Pause" : "Play"}</span>
                      </button>
                      {selectedClip?.start_sec !== null && selectedClip?.start_sec !== undefined && (
                        <button
                          type="button"
                          disabled={!ytReady}
                          onClick={() => seekYouTubeTo(selectedClip.start_sec!)}
                          className="px-3 py-1.5 rounded-lg bg-[var(--editor-field)] hover:bg-[var(--editor-line)] text-xs font-mono"
                        >
                          Jump to {selectedClip.timestamp_start}
                        </button>
                      )}
                    </div>
                    <span className="text-xs font-mono text-[var(--editor-muted)]">{formatClock(ytCurrentTime)}</span>
                  </div>
                </div>
              )}

                </section>
              ) : privateMode && <LocalAudioPreview seek={audioSeek} start={selectedClip?.start_sec} end={selectedClip?.end_sec} />}
              {hasTimestamps && (
              <div className="editor-cue-map">
                  <div className="editor-map-label">Source cue map</div>
              <div className="space-y-2">
                {/* Clip Markers Track */}
                <div role="group" aria-label="Timeline clips" className="relative h-7 rounded-lg bg-[var(--editor-field)] border border-[var(--editor-line)] overflow-hidden">
                  {clips.map((clip, cIdx) => {
                    if (clip.start_sec === null || clip.start_sec === undefined) return null;
                    const startPct = percent(clip.start_sec);
                    const widthPct = clip.end_sec == null ? 0 : percent(clip.end_sec - clip.start_sec);
                    const isSelected = cIdx === selectedClipIdx;
                    return (
                      <button
                        key={clip.id + cIdx}
                        type="button"
                        onClick={() => selectClipAndSync(cIdx)}
                        aria-pressed={isSelected}
                        aria-label={clip.timestamp_start + " " + clip.title + ", " + describeCut(clip)}
                        style={{ left: "min(calc(100% - 4px), " + startPct + "%)", width: widthPct + "%" }}
                        title={`${clip.title} (${clip.timestamp_start}–${clip.timestamp_end})`}
                        className={`absolute top-1 bottom-1 min-w-1 rounded text-[10px] font-mono px-1.5 truncate text-left transition-colors ${
                          isSelected
                            ? "bg-[var(--editor-accent)] text-white font-semibold z-10"
                            : "bg-[var(--editor-highlight)] text-[var(--editor-ink)] font-medium hover:bg-[var(--editor-highlight)]"
                        }`}
                      >
                        {clip.timestamp_start} {clip.title}
                      </button>
                    );
                  })}
                </div>

                <div role="group" aria-label="Timeline cues" className="max-h-40 overflow-auto rounded-lg border border-[var(--editor-line)]">
                  <div className="relative bg-[var(--editor-field)]" style={{ height: Math.max(lanes, 1) * 25 }}>
                    {placements.map(({ cue, index, lane }) => {
                      const start = cue.start_sec ?? 0;
                      const width = cue.end_sec == null ? 0 : percent(cue.end_sec - start);
                      const timing = cue.end_sec == null ? "start only" : cue.timing === "inferred_end" ? "estimated end" : "exact bounds";
                      const active = index === activeSegmentIdx;
                      return (
                        <button
                          key={cue.cue_id ?? index}
                          type="button"
                          onClick={() => selectSegmentAndSync(cue, index)}
                          aria-label={"Cue " + (index + 1) + ", " + cue.timestamp + ", " + timing}
                          aria-pressed={active}
                          style={{ top: lane * 25 + 2, left: "min(calc(100% - 4px), " + percent(start) + "%)", width: width + "%" }}
                          title={cue.timestamp + " · " + timing + " · " + cue.text}
                          className={"absolute h-[21px] min-w-1 truncate rounded border border-[var(--editor-line)] px-1 text-left text-[10px] font-mono " +
                            (active ? "bg-[var(--editor-tint)] text-[var(--editor-ink)] font-bold" : "bg-[var(--editor-line)] text-[var(--editor-ink)] hover:bg-[var(--editor-line)]") +
                            (cue.timing === "inferred_end" ? " border-dashed" : "")}
                        >
                          {cue.timestamp}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
                </div>
              )}
              {!hasTimestamps && <p className="editor-map-label px-4 py-2">Untimed Text Mode</p>}
              <ol className="transcript-cues">
                {segments.map((cue, index) => (
                  <li key={cue.cue_id ?? index} data-active={activeSegmentIdx === index}>
                    <button type="button" className="transcript-cue" aria-pressed={activeSegmentIdx === index}
                      ref={(node) => { if (node) cueRefs.current.set(index, node); else cueRefs.current.delete(index); }}
                      onClick={() => selectSegmentAndSync(cue, index)}>
                      <span className="editor-time">{formatCueClock(cue.start_sec, cue.timestamp)}</span>
                      <span className="transcript-text">
                        {cue.speaker && <strong>{cue.speaker}</strong>}
                        <span>{cue.text}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <div className="editor-empty">
              <FileText size={22} />
              <h3>Waiting for a transcript</h3>
              <p>{privateMode ? "Paste a transcript above or open the fictional episode." : "Open the fictional episode to explore the transcript."}</p>
              <button type="button" className="editor-control" onClick={() => loadCuratedDemo()}>Open sample episode</button>
            </div>
          )}
        </section>

        <aside ref={inspectorRef} id="clip-inspector" className="editor-inspector" data-open={showInspector} data-tab={inspectorTab}
          tabIndex={-1} aria-labelledby="clip-heading"
          onKeyDown={(event) => { if (showInspector && event.key === "Escape") closeInspector(); }}>
          <div className="editor-pane-heading">
            <h2 id="clip-heading">Clip inspector</h2>
            <button type="button" className="editor-text-action editor-close-inspector" onClick={closeInspector}>Back to transcript</button>
          </div>
          {selectedQuote ? (
            <div className="editor-selected">
              <p className="editor-time">{selectedClip ? describeCut(selectedClip) : formatCueClock(sourceCue?.start_sec, sourceCue?.timestamp)}</p>
              <blockquote>{selectedQuote}</blockquote>
              {selectedClip && <div className="editor-clip-actions">
                {saveButton}
                <button type="button" className="editor-control" onClick={() => {
                  setRepurposeSourceText(selectedClip.original_excerpt);
                  router.push("/repurpose");
                }}>Repurpose This Clip <Repeat2 size={14} /></button>
              </div>}
            </div>
          ) : <p className="editor-empty-inspector">Select a transcript cue or suggested clip.</p>}
          {segments.length > 0 && <>
            <div role="tablist" onKeyDown={handleTabKeys} aria-label="Inspector views" className="editor-tabs">
              <button type="button" {...tabProps("clip-inspector", "package", inspectorTab)}
                onClick={() => setInspectorTab("package")}>Edit Package</button>
              <button type="button" ref={shortlistTabRef} {...tabProps("clip-inspector", "shortlist", inspectorTab)}
                onClick={() => setInspectorTab("shortlist")}>Shortlist ({shortlisted.length})</button>
            </div>
            <TabPanels group="clip-inspector" tabs={["package", "shortlist"]} selected={inspectorTab} focusable>
              <div className="editor-tab-content">
              {inspectorTab === "package" && (selectedClip ? (
                <div className="space-y-3 text-xs">
                  {hasTimestamps && !selectedClip.editorial_assessment?.timing_verified && (
                    <p className="text-xs text-[var(--editor-muted)]">Timing is provisional or incomplete. Verify in the source recording before editing. Subtitle export requires explicit cue boundaries.</p>
                  )}
                  {/* Boundary Adjuster (only when timed) */}
                  {privateMode && hasTimestamps && (
                    <div className="p-3 rounded-xl bg-[var(--editor-field)] border border-[var(--editor-line)] space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--editor-ink)]">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--editor-accent)]" />
                        <span>Clip range · seconds</span>
                      </div>
                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-center">
                        <input
                          type="number"
                          min={0}
                          step="0.001"
                          value={trimStart}
                          onChange={(e) => setTrimStart(e.target.value)}
                          aria-label="Start seconds"
                          className="px-2 py-1.5 rounded border border-[var(--editor-line)] bg-[var(--editor-paper)] font-mono text-xs"
                        />
                        <input
                          type="number"
                          min={0}
                          step="0.001"
                          value={trimEnd}
                          onChange={(e) => setTrimEnd(e.target.value)}
                          aria-label="End seconds"
                          className="px-2 py-1.5 rounded border border-[var(--editor-line)] bg-[var(--editor-paper)] font-mono text-xs"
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
                  <div className="p-3 rounded-xl bg-[var(--editor-field)] border border-[var(--editor-line)] space-y-2">
                    <div>
                      <span className="font-semibold text-[var(--editor-ink)] block">Editing Notes</span>
                      <p className="text-[var(--editor-muted)] mt-0.5 leading-relaxed">{selectedClip.editing_notes}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-[var(--editor-ink)] block">B-Roll Suggestions</span>
                      <p className="text-[var(--editor-muted)] mt-0.5 leading-relaxed">{selectedClip.b_roll_suggestions}</p>
                    </div>
                    <div>
                      <span className="font-semibold text-[var(--editor-ink)] block">Why Selected</span>
                      <p className="text-[var(--editor-muted)] mt-0.5">{selectedClip.reason}</p>
                    </div>
                  </div>

                  {/* Alternative Titles & Social Drafts */}
                  <div className="p-3 rounded-xl bg-[var(--editor-field)] border border-[var(--editor-line)] space-y-2">
                    <span className="font-semibold text-[var(--editor-ink)] block">Alternative Titles</span>
                    <ul className="space-y-1 text-[var(--editor-ink)]">
                      {(selectedClip.alternative_titles || []).map((t, i) => (
                        <li key={i} className="flex items-center justify-between gap-2">
                          <span>{t}</span>
                          <button
                            type="button"
                            onClick={() => copyText(t, `alt-${i}`)}
                            className="text-[11px] text-[var(--editor-accent)] shrink-0"
                          >
                            {copiedKey === `alt-${i}` ? "Copied" : "Copy"}
                          </button>
                        </li>
                      ))}
                    </ul>
                    {selectedClip.caption_draft && (
                      <div className="pt-2 border-t border-[var(--editor-line)]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[var(--editor-ink)]">Caption Draft (Editorial)</span>
                          <button
                            type="button"
                            aria-label={copiedKey === "cap" ? "Suggested caption copied" : "Copy suggested caption"}
                            onClick={() => copyText(selectedClip.caption_draft, "cap")}
                            className="text-[11px] text-[var(--editor-accent)]"
                          >
                            {copiedKey === "cap" ? "Copied" : "Copy"}
                          </button>
                        </div>
                        <p className="text-[var(--editor-muted)] mt-1">{selectedClip.caption_draft}</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : <p className="editor-empty-inspector">Choose a suggested clip to adjust its bounds and build the edit package.</p>)}
              {inspectorTab === "shortlist" && (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={exportShortlistMarkdown}
                      className="btn-surface px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>Export Markdown</span>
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
                    <button type="button" className="btn-surface px-2.5 py-1.5 rounded-lg" onClick={() => {
                      const list = shortlisted.length > 0 ? shortlisted : selectedClip ? [selectedClip] : [];
                      const cell = (value: unknown) => {
                        const text = String(value ?? "");
                        const safe = /^\s*[=+\-@]/.test(text) ? "'" + text : text;
                        return '"' + safe.replaceAll('"', '""') + '"';
                      };
                      const rows = list.map((clip) => [
                        activeEpisode?.title, clip.title, clip.start_sec, clip.end_sec,
                        clip.cue_ids?.join(" "), clip.original_excerpt, clip.editing_notes,
                      ].map(cell).join(","));
                      downloadFile(["episode,title,start_seconds,end_seconds,cues,excerpt,editing_notes", ...rows].join("\r\n"),
                        "cutting-room-package.csv", "text/csv");
                    }}>Export CSV</button>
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
                      <span className="text-[11px] text-[var(--editor-muted)] py-1.5">
                        SRT export disabled (no verified timestamps)
                      </span>
                    )}
                  </div>

                  {shortlisted.length === 0 ? (
                    <p className="text-xs text-[var(--editor-muted)] py-6 text-center">
                      No clips shortlisted yet. Save a selected clip to build the handoff.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {shortlisted.map((c) => (
                        <div key={JSON.stringify([c.id, c.start_sec, c.end_sec, c.cue_ids])} className="p-3 rounded-xl bg-[var(--editor-field)] border border-[var(--editor-line)] space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--editor-ink)]">{c.title}</span>
                            <span className="font-mono text-[11px] text-[var(--editor-muted)]">
                              {describeCut(c)}
                            </span>
                          </div>
                          <blockquote className="saved-quote">{c.original_excerpt}</blockquote>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRepurposeSourceText(c.original_excerpt);
                                router.push("/repurpose");
                              }}
                              className="text-[11px] font-medium text-[var(--editor-accent)] hover:underline"
                            >
                              Send to Repurpose →
                            </button>
                            {c.srt_content && <button type="button"
                              className="btn-surface rounded-lg px-2 py-1"
                              onClick={() => downloadFile(c.srt_content!, c.id + "-saved.srt", "text/plain")}>
                              Download saved .SRT
                            </button>}
                            <button
                              type="button"
                              aria-disabled={shortlistBusy}
                              onClick={(event) => saveShortlist(c, event.currentTarget)}
                              className="text-[11px] text-[var(--editor-muted)] hover:text-[var(--editor-accent)]"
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
              </div>
            </TabPanels>
          </>}
        </aside>
      </div>
      {segments.length > 0 && <div className="editor-mobile-actions">
        <button type="button" ref={mobileClipRef} className="editor-control" aria-controls="clip-inspector"
          aria-expanded={showInspector} onClick={openInspector}>Clip details <ChevronDown size={15} /></button>
        {saveButton}
      </div>}
      <p role="status" className="sr-only">{shortlistNotice}</p>
    </div>
  );
}
