"use client";

import React, { useState, useEffect } from "react";
import { Copy, Check, Download, AlertTriangle, FileText } from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { apiFetch } from "@/lib/api";
import { CURATED_DEMO_EPISODE } from "@/lib/curatedDemo";
import { ModeBadge } from "./ModeBadge";

const WRITING_STYLES = [
  { id: "Conversational", desc: "Warm, direct, natural editorial voice" },
  { id: "Analytical", desc: "Structured trade-offs and reasoning" },
  { id: "Story-driven", desc: "Concrete scene or turning-point lead" },
  { id: "Punchy", desc: "Tight pacing and high-contrast lines" },
  { id: "Educational", desc: "Step-by-step teaching distinctions" },
];

export function RepurposeWorkspace() {
  const { activeEpisode, repurposeSourceText, setRepurposeSourceText } = useEpisode();
  const [sourceText, setSourceText] = useState("");
  const [style, setStyle] = useState("Conversational");
  const [cta, setCta] = useState("What trade-offs have you run into here?");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<any | null>(null);
  const [activeFormat, setActiveFormat] = useState<"linkedin" | "thread" | "newsletter" | "carousel" | "caption">("linkedin");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (repurposeSourceText) {
      setSourceText(repurposeSourceText);
    } else if (activeEpisode?.shortlisted_clips_json?.length) {
      setSourceText(activeEpisode.shortlisted_clips_json[0].original_excerpt);
    } else if (activeEpisode?.clips_json?.length) {
      setSourceText(activeEpisode.clips_json[0].original_excerpt);
    }
  }, [repurposeSourceText, activeEpisode]);

  const generateDrafts = async (e?: React.FormEvent, useDemo = false) => {
    if (e) e.preventDefault();
    if (!useDemo && !sourceText.trim()) return;

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<any>("/content/repurpose", {
        method: "POST",
        body: JSON.stringify({
          transcript_text: useDemo ? CURATED_DEMO_EPISODE.clips_json![0].original_excerpt : sourceText.trim(),
          tone: style,
          cta: cta.trim() || undefined,
          source_episode: activeEpisode?.title || (useDemo ? CURATED_DEMO_EPISODE.title : undefined),
          use_demo: useDemo,
        }),
      });
      setDrafts(res);
      if (useDemo && res.source_passage) {
        setSourceText(res.source_passage);
      }
    } catch (err) {
      if (useDemo) {
        const clip = CURATED_DEMO_EPISODE.clips_json![0];
        setSourceText(clip.original_excerpt);
        setDrafts({
          execution_mode: "demo",
          source_passage: clip.original_excerpt,
          source_episode: CURATED_DEMO_EPISODE.title,
          style,
          notice: "Curated offline demo draft grounded in Ep. 014 (Maya Nair).",
          linkedin_post: clip.social_copy.linkedin,
          twitter_thread: [
            `Notes from ${CURATED_DEMO_EPISODE.title}:`,
            clip.suggested_hook,
            `"${clip.original_excerpt.slice(0, 220)}"`,
            cta,
          ],
          newsletter: `Subject: Why room reflections matter more than mic specs\n\nPassage from Ep. 014:\n"${clip.original_excerpt}"\n\nTakeaway: Fix room reflections with a moving blanket and dynamic mic before upgrading hardware.`,
          linkedin_carousel: [
            { slide_number: 1, title: "The Bedroom Mic Trap", content: clip.suggested_hook },
            { slide_number: 2, title: "What a Condenser Captures", content: "Bright condensers in bare concrete rooms record drywall reflections in high resolution." },
            { slide_number: 3, title: "Practical Fix", content: "Pair a $90 dynamic mic with a heavy moving blanket behind the speaker." },
          ],
          short_caption: clip.social_copy.short_caption,
        });
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Could not generate drafts. Check backend connection.");
      }
    } finally {
      setLoading(false);
    }
  };

  const copyDraft = (txt: string, key: string) => {
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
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
      </form>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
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
              <div role="tablist" aria-label="Content formats" className="flex items-center gap-1 overflow-x-auto text-xs">
                {[
                  { id: "linkedin", label: "LinkedIn Post" },
                  { id: "thread", label: "Social Thread" },
                  { id: "newsletter", label: "Newsletter" },
                  { id: "carousel", label: "Carousel Outline" },
                  { id: "caption", label: "Short Caption" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={activeFormat === f.id}
                    onClick={() => setActiveFormat(f.id as any)}
                    className={`px-3 py-1.5 whitespace-nowrap font-medium ${
                      activeFormat === f.id ? "text-[#232326]" : "text-[#686872]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={downloadDraftTxt}
                className="btn-surface px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .TXT</span>
              </button>
            </div>

            {activeFormat === "linkedin" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Editable LinkedIn draft (not published)</span>
                  <button
                    type="button"
                    onClick={() => copyDraft(drafts.linkedin_post || "", "li")}
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "li" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "li" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={10}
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
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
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
                      value={post}
                      onChange={(e) => {
                        const updated = [...(drafts.twitter_thread || [])];
                        updated[idx] = e.target.value;
                        setDrafts({ ...drafts, twitter_thread: updated });
                      }}
                      className="w-full bg-transparent text-sm text-[#232326] focus:outline-none resize-none"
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
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "nl" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "nl" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={10}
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
                          .map((s: any) => `Slide ${s.slide_number}: ${s.title}\n${s.content}`)
                          .join("\n\n"),
                        "car"
                      )
                    }
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "car" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "car" ? "Copied" : "Copy Outline"}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(drafts.linkedin_carousel || []).map((slide: any, i: number) => (
                    <div key={i} className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2">
                      <span className="text-[11px] font-mono text-[#A83812] bg-[#FFF1EC] px-2 py-0.5 rounded">
                        Slide {slide.slide_number}
                      </span>
                      <h4 className="font-heading text-sm font-bold text-[#232326]">{slide.title}</h4>
                      <p className="text-xs text-[#686872] leading-relaxed">{slide.content}</p>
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
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "sc" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "sc" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={drafts.short_caption || ""}
                  onChange={(e) => setDrafts({ ...drafts, short_caption: e.target.value })}
                  className="w-full p-4 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm text-[#232326]"
                />
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
