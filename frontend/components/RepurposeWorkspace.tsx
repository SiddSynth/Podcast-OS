"use client";

import React, { useState, useEffect, useRef } from "react";
import { Copy, Check, Download, AlertTriangle } from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { apiFetch } from "@/lib/api";
import { CURATED_DEMO_EPISODE, EpisodeSession } from "@/lib/curatedDemo";
import { ModeBadge } from "./ModeBadge";
import { handleTabKeys, TabPanels, tabProps } from "@/lib/tabKeyboard";

const WRITING_STYLES = [
  { id: "Conversational", desc: "Warm, direct, natural editorial voice" },
  { id: "Analytical", desc: "Structured trade-offs and reasoning" },
  { id: "Story-driven", desc: "Concrete scene or turning-point lead" },
  { id: "Punchy", desc: "Tight pacing and high-contrast lines" },
  { id: "Educational", desc: "Step-by-step teaching distinctions" },
];

const DRAFT_FORMATS = [
  { id: "linkedin", label: "LinkedIn Post" },
  { id: "thread", label: "Social Thread" },
  { id: "newsletter", label: "Newsletter" },
  { id: "carousel", label: "Carousel Outline" },
  { id: "caption", label: "Short Caption" },
] as const;


interface Drafts {
  episode_id?: number;
  execution_mode: string;
  source_episode: string;
  source_passage: string;
  style: string;
  notice?: string;
  linkedin_post: string;
  twitter_thread: string[];
  newsletter: string;
  linkedin_carousel: { slide_number: number; title: string; content: string }[];
  short_caption: string;
}


export function RepurposeWorkspace() {
  const { activeEpisode, applyEpisodeUpdate, repurposeSourceText, setRepurposeSourceText, health } = useEpisode();
  const publicDemo = health.runtime === "public-demo";
  const [useGemini, setUseGemini] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [length, setLength] = useState("standard");
  const [style, setStyle] = useState("Conversational");
  const [cta, setCta] = useState("What trade-offs have you run into here?");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Drafts | null>(null);
  const [activeFormat, setActiveFormat] = useState<typeof DRAFT_FORMATS[number]["id"]>("linkedin");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const initialized = useRef<number | string | null>(null);
  useEffect(() => {
    if (repurposeSourceText) {
      initialized.current = activeEpisode?.id ?? null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume a source passed from Cutting Room.
      setSourceText(repurposeSourceText);
      setDrafts(null);
      setRepurposeSourceText("");
      return;
    }
    if (!activeEpisode || initialized.current === activeEpisode.id) return;
    initialized.current = activeEpisode.id;
    const saved = activeEpisode.repurposed_drafts_json;
    if (saved?.source_passage) {
      const restored = saved as unknown as Drafts;
      setDrafts(restored);
      setSourceText(restored.source_passage);
      return;
    }
    setDrafts(null);
    const firstClip = activeEpisode.shortlisted_clips_json?.[0] ?? activeEpisode.clips_json?.[0];
    setSourceText(firstClip?.original_excerpt ?? "");
  }, [repurposeSourceText, activeEpisode, setRepurposeSourceText]);


  const generateDrafts = async (e?: React.FormEvent, useDemo = false) => {
    if (e) e.preventDefault();
    if (!useDemo && !sourceText.trim()) return;

    setLoading(true);
    setErrorMsg(null);
    try {
      const clip = CURATED_DEMO_EPISODE.clips_json?.find((item) => item.original_excerpt === sourceText);
      if (publicDemo && !useDemo && !clip) {
        throw new Error("Choose an excerpt from the fictional episode.");
      }
      const body = publicDemo ? { use_demo: true, sample_clip_id: useDemo ? undefined : clip?.id } : {
        transcript_text: useDemo ? "" : sourceText.trim(),
        tone: style,
        length,
        cta: cta.trim() || undefined,
        source_episode: activeEpisode?.title,
        use_demo: useDemo,
        use_gemini: useGemini && !useDemo,
      };
      const res = await apiFetch<Drafts>("/content/repurpose", { method: "POST", body: JSON.stringify(body) });
      setDrafts({ ...res, episode_id: typeof activeEpisode?.id === "number" ? activeEpisode.id : undefined });
      if (useDemo) setSourceText(res.source_passage);
      setSaveNotice("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not generate drafts.");
    } finally {
      setUseGemini(false);
      setLoading(false);
    }
  };

  const copyDraft = async (txt: string, key: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setErrorMsg("Clipboard unavailable. Download the draft or copy the text manually.");
    }
  };

  const saveDrafts = async () => {
    if (!drafts || drafts.episode_id !== activeEpisode?.id || typeof activeEpisode?.id !== "number") return;
    setSaveNotice("");
    setErrorMsg(null);
    try {
      const updated = await apiFetch<EpisodeSession>("/episodes/" + activeEpisode.id, {
        method: "PATCH", body: JSON.stringify({ repurposed_drafts_json: drafts }),
      });
      applyEpisodeUpdate(updated);
      setSaveNotice("Drafts saved to this episode.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save drafts.");
    }
  };

  const downloadDraftTxt = () => {
    if (!drafts) return;
    const text = [
      `SOURCE EPISODE: ${drafts.source_episode || "Transcript"}`,
      `STYLE: ${drafts.style || style}`,
      "",
      "=== ORIGINAL TRANSCRIPT PASSAGE ===",
      drafts.source_passage || sourceText,
      "",
      "=== LINKEDIN DRAFT ===",
      drafts.linkedin_post || "",
      "",
      "=== SOCIAL THREAD ===",
      ...(drafts.twitter_thread || []).map((t: string, i: number) => `${i + 1}. ${t}`),
      "",
      "=== NEWSLETTER ===",
      drafts.newsletter || "",
      "",
      "=== LINKEDIN CAROUSEL ===",
      ...drafts.linkedin_carousel.map((slide) => slide.title + "\n" + slide.content),
      "",
      "=== SHORT-FORM CAPTION ===",
      drafts.short_caption || "",
    ].join("\n");
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "repurposed-drafts.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const availableClips = [
    ...(activeEpisode?.shortlisted_clips_json || []),
    ...(activeEpisode?.clips_json || []).filter(
      (c) => !(activeEpisode?.shortlisted_clips_json || []).some((s) => s.id === c.id)
    ),
  ];

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">
            Repurpose: One Conversation, Multiple Formats
          </h1>
          <p className="text-sm text-[#686872] mt-1">
            Draft faithful written formats directly from a transcript passage or shortlisted clip. Drafts stay editable and are never auto-published.
          </p>
        </div>

        <button
          type="button"
          onClick={() => generateDrafts(undefined, true)}
          className="btn-surface px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
        >
          Load Demo Passage (Ep. 014)
        </button>
      </div>

      {/* Source Passage Selector + Style Controls */}
      <form onSubmit={(e) => generateDrafts(e, false)} className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-5">
        {availableClips.length > 0 && (
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#686872] block">
              Pull from active episode clips ({activeEpisode?.title}):
            </span>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {availableClips.slice(0, 6).map((c, i) => (
                <button
                  key={c.id + i}
                  type="button"
                  onClick={() => {
                    setSourceText(c.original_excerpt);
                    setRepurposeSourceText(c.original_excerpt);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] hover:border-[#F43F85] text-xs text-[#232326] whitespace-nowrap"
                >
                  {c.timestamp_start ? `[${c.timestamp_start}] ` : ""}
                  {c.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="rep-source" className="block text-xs font-medium text-[#232326] mb-1.5">
            Source Transcript Passage *
          </label>
          <textarea
            id="rep-source"
            rows={4}
            required
            readOnly={publicDemo}
            aria-label="Source transcript passage"
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Paste a transcript excerpt or select a clip from the Cutting Room..."
            className="w-full p-3 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm leading-relaxed"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-7 space-y-1.5">
            <span className="block text-xs font-medium text-[#232326]">Editorial Tone</span>
            <div className="flex flex-wrap gap-2">
              {WRITING_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={publicDemo}
                  aria-pressed={style === s.id}
                  onClick={() => setStyle(s.id)}
                  title={s.desc}
                  className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                    style === s.id
                      ? "bg-[#232326] text-[#FFFFFF] border-[#232326] font-semibold"
                      : "bg-[#F4F4F6] text-[#232326] border-[#E2E2E8] hover:border-[#232326]/40"
                  }`}
                >
                  {s.id}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="rep-cta" className="block text-xs font-medium text-[#232326] mb-1.5">
              Closing Question / CTA
            </label>
            <input
              id="rep-cta"
              type="text"
              disabled={publicDemo}
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs"
            />
          </div>

          <div className="lg:col-span-2">
            <button
              type="submit"
              disabled={loading || !sourceText.trim()}
              className="w-full btn-pink py-2.5 px-4 rounded-xl text-xs font-semibold disabled:opacity-50"
            >
              {loading ? "Drafting..." : "Create Drafts"}
            </button>
          </div>
        </div>
        {!publicDemo && <label className="block text-sm">Draft length
          <select value={length} onChange={(e) => setLength(e.target.value)} className="block rounded-lg border p-2">
            <option value="brief">Brief</option><option value="standard">Standard</option><option value="expanded">Expanded</option>
          </select>
        </label>}
        {!publicDemo && <label className="block text-xs text-[#686872]">
          <input type="checkbox" className="mr-2" checked={useGemini} onChange={(e) => setUseGemini(e.target.checked)} />
          Send up to 9,000 characters from this passage, its episode title, style, length and call to action to Google Gemini for this draft.
          Keep sensitive material in local mode, especially when using unpaid Gemini.
        </label>}
        {publicDemo && <p className="text-xs text-[#686872]">Open the private installation to draft from your own transcript.</p>}
      </form>

      <p role="status" className="sr-only">
        {loading ? "Creating drafts." : drafts && !errorMsg ? "Drafts ready." : ""}
      </p>
      {errorMsg && (
        <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-3">
          <div role="alert" className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => generateDrafts(undefined, true)} className="btn-surface px-3 py-1.5 rounded-lg text-xs">
            Try Curated Demo
          </button>
        </div>
      )}

      {drafts && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Provenance Source Excerpt */}
          <aside className="lg:col-span-4 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 space-y-3 h-fit">
            <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-2.5">
              <span className="text-xs font-semibold text-[#4A3293] bg-[#F3EFFD] px-2 py-0.5 rounded">
                Original Transcript Source
              </span>
              <ModeBadge mode={drafts.execution_mode} />
            </div>
            <p className="text-xs text-[#232326] leading-relaxed whitespace-pre-wrap">
              &ldquo;{drafts.source_passage || sourceText}&rdquo;
            </p>
            {drafts.notice && <p className="text-[11px] text-[#686872] pt-2 border-t border-[#E2E2E8]">{drafts.notice}</p>}
          </aside>

          {/* Right: Editable Format Workspace */}
          <section className="lg:col-span-8 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E2E8] pb-3">
              <div role="tablist" onKeyDown={handleTabKeys} aria-label="Content formats" className="flex items-center gap-1 overflow-x-auto text-xs">
                {DRAFT_FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    {...tabProps("draft-format", f.id, activeFormat)}
                    onClick={() => setActiveFormat(f.id)}
                    className={`px-3 py-1.5 whitespace-nowrap font-medium ${
                      activeFormat === f.id ? "text-[#232326]" : "text-[#686872]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {!publicDemo && drafts.episode_id === activeEpisode?.id && typeof activeEpisode?.id === "number" &&
                <button type="button" className="btn-surface px-3 py-2 rounded-xl" onClick={saveDrafts}>Save drafts to episode</button>}
              <p role="status" className={saveNotice ? "text-xs" : "sr-only"}>{saveNotice}</p>
              <button
                type="button"
                onClick={downloadDraftTxt}
                className="btn-surface px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .TXT</span>
              </button>
            </div>

            <TabPanels group="draft-format" tabs={DRAFT_FORMATS.map((format) => format.id)} selected={activeFormat} focusable>
            {activeFormat === "linkedin" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Editable LinkedIn draft (not published)</span>
                  <button
                    type="button"
                    onClick={() => copyDraft(drafts.linkedin_post || "", "li")}
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "li" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "li" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={10}
                  aria-label="LinkedIn draft"
                  value={drafts.linkedin_post || ""}
                  onChange={(e) => setDrafts({ ...drafts, linkedin_post: e.target.value })}
                  className="w-full p-4 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm text-[#232326] leading-relaxed"
                />
              </div>
            )}

            {activeFormat === "thread" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Thread sequence ({(drafts.twitter_thread || []).length} posts)</span>
                  <button
                    type="button"
                    onClick={() => copyDraft((drafts.twitter_thread || []).join("\n\n---\n\n"), "th")}
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "th" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "th" ? "Copied Thread" : "Copy Thread"}</span>
                  </button>
                </div>
                {(drafts.twitter_thread || []).map((post: string, idx: number) => (
                  <div key={idx} className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-1">
                    <span className="text-[11px] font-mono text-[#686872]">Post {idx + 1}</span>
                    <textarea
                      rows={2}
                      aria-label={"Thread post " + (idx + 1)}
                      value={post}
                      onChange={(e) => {
                        const updated = [...(drafts.twitter_thread || [])];
                        updated[idx] = e.target.value;
                        setDrafts({ ...drafts, twitter_thread: updated });
                      }}
                      className="w-full bg-transparent text-sm text-[#232326] resize-none"
                    />
                  </div>
                ))}
              </div>
            )}

            {activeFormat === "newsletter" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Newsletter digest draft</span>
                  <button
                    type="button"
                    onClick={() => copyDraft(drafts.newsletter || "", "nl")}
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "nl" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "nl" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={10}
                  aria-label="Newsletter draft"
                  value={drafts.newsletter || ""}
                  onChange={(e) => setDrafts({ ...drafts, newsletter: e.target.value })}
                  className="w-full p-4 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm text-[#232326] leading-relaxed"
                />
              </div>
            )}

            {activeFormat === "carousel" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Carousel outline cards</span>
                  <button
                    type="button"
                    onClick={() =>
                      copyDraft(
                        (drafts.linkedin_carousel || [])
                          .map((s) => `Slide ${s.slide_number}: ${s.title}\n${s.content}`)
                          .join("\n\n"),
                        "car"
                      )
                    }
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "car" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "car" ? "Copied" : "Copy Outline"}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(drafts.linkedin_carousel || []).map((slide, i: number) => (
                    <div key={i} className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2">
                      <span className="text-[11px] font-mono text-[#A83812] bg-[#FFF1EC] px-2 py-0.5 rounded">
                        Slide {slide.slide_number}
                      </span>
                      <input aria-label={"Slide " + slide.slide_number + " title"} value={slide.title}
                        onChange={(event) => setDrafts({ ...drafts, linkedin_carousel: drafts.linkedin_carousel.map((row, index) =>
                          index === i ? { ...row, title: event.target.value } : row) })}
                        className="w-full rounded border p-2 text-sm" />
                      <textarea aria-label={"Slide " + slide.slide_number + " content"} value={slide.content}
                        onChange={(event) => setDrafts({ ...drafts, linkedin_carousel: drafts.linkedin_carousel.map((row, index) =>
                          index === i ? { ...row, content: event.target.value } : row) })}
                        className="w-full rounded border p-2 text-sm" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeFormat === "caption" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Short-form video caption</span>
                  <button
                    type="button"
                    onClick={() => copyDraft(drafts.short_caption || "", "sc")}
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "sc" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "sc" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={5}
                  aria-label="Short-form video caption"
                  value={drafts.short_caption || ""}
                  onChange={(e) => setDrafts({ ...drafts, short_caption: e.target.value })}
                  className="w-full p-4 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm text-[#232326]"
                />
              </div>
            )}
            </TabPanels>
          </section>
        </div>
      )}
    </div>
  );
}
