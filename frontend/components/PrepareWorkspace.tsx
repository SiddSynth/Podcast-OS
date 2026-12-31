"use client";

import React, { useState } from "react";
import {
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  BookCheck,
  Download,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useEpisode } from "@/lib/episodeContext";
import { CURATED_DEMO_DOSSIER, EpisodeSession } from "@/lib/curatedDemo";
import { ModeBadge } from "./ModeBadge";

interface ShortlistItem {
  id: string;
  category: string;
  text: string;
}

interface Dossier {
  guest_name: string;
  company?: string;
  status?: string;
  summary?: string;
  execution_mode: string;
  notice?: string;
  verified_background: { fact: string; source_label: string; source_url?: string | null }[];
  career_timeline: { year: string; event: string }[];
  sources: { title: string; url?: string | null; snippet?: string }[];
  questions: { category: string; questions: string[] }[];
  themes?: string[];
  discussion_angles?: string[];
  podcast_brief?: string;
  shortlist?: ShortlistItem[];
}

interface SavedReport {
  id: number;
  analysis_raw: Dossier | null;
}

function episodeScope(episode: EpisodeSession | null) {
  return episode && typeof episode.id === "number" ? { id: episode.id, title: episode.title } : undefined;
}

export function PrepareWorkspace() {
  const { health, activeEpisode, episodeListStatus, refreshEpisodes } = useEpisode();
  const scopeReady = episodeListStatus === "ready";
  const canRunResearch = health.runtime === "public-demo" || scopeReady;
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [website, setWebsite] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dossier, setDossier] = useState<Dossier | null>(null);

  const [reportId, setReportId] = useState<number>();
  const [planEpisode, setPlanEpisode] = useState<{ id: number; title: string }>();
  const [planBusy, setPlanBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [shortlist, setShortlist] = useState<ShortlistItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [customQuestion, setCustomQuestion] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const runResearch = async (e?: React.FormEvent, useDemo = false) => {
    if (e) e.preventDefault();
    if (!canRunResearch) return;
    if (!useDemo && (!name.trim() || health.runtime !== "private")) return;

    setLoading(true);
    setErrorMsg(null);

    try {
      const resp = await apiFetch<{ id?: number; analysis_raw: Dossier }>("/guests/research", {
        method: "POST",
        body: JSON.stringify({
          name: useDemo ? "Maya Nair" : name.trim(),
          company: useDemo ? "Loomcraft Audio" : company.trim() || undefined,
          website: useDemo ? undefined : website.trim() || undefined,
          use_demo: useDemo,
        }),
      });
      const raw = resp.analysis_raw;
      setReportId(resp.id);
      setPlanEpisode(episodeScope(activeEpisode));
      setSelectedCategory("All");
      setEditingId(null);
      setSaved("");
      setDossier(raw);
      seedInitialShortlist(raw.questions || []);
    } catch (err) {
      if (useDemo) {
        setReportId(undefined);
        setPlanEpisode(undefined);
        setSaved("");
        setSelectedCategory("All");
        setEditingId(null);
        setDossier(CURATED_DEMO_DOSSIER);
        seedInitialShortlist(CURATED_DEMO_DOSSIER.questions);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Guest research failed. Check backend connectivity or load the Curated Demo explicitly."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const seedInitialShortlist = (categories: Array<{ category: string; questions: string[] }>) => {
    const picked: ShortlistItem[] = [];
    categories.slice(0, 5).forEach((cat, idx) => {
      if (cat.questions && cat.questions[0]) {
        picked.push({
          id: `sl-${idx}-${Date.now()}`,
          category: cat.category,
          text: cat.questions[0],
        });
      }
    });
    setShortlist(picked);
  };

  const toggleInShortlist = (category: string, text: string) => {
    const exists = shortlist.find((s) => s.text === text);
    if (exists) {
      setShortlist((prev) => prev.filter((s) => s.id !== exists.id));
    } else {
      setShortlist((prev) => [
        ...prev,
        { id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, category, text },
      ]);
    }
  };

  const moveShortlist = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= shortlist.length) return;
    const copy = [...shortlist];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    setShortlist(copy);
  };

  const addCustomToShortlist = () => {
    if (!customQuestion.trim()) return;
    setShortlist((prev) => [
      ...prev,
      { id: `sl-custom-${Date.now()}`, category: "Custom", text: customQuestion.trim() },
    ]);
    setCustomQuestion("");
  };

  const saveEdit = (id: string) => {
    if (!editDraft.trim()) return;
    setShortlist((prev) => prev.map((s) => (s.id === id ? { ...s, text: editDraft.trim() } : s)));
    setEditingId(null);
  };

  const saveInterviewPlan = async () => {
    if (!reportId || planBusy) return;
    setPlanBusy(true);
    setSaved("");
    setErrorMsg(null);
    try {
      await apiFetch("/guests/report/" + reportId + "/shortlist", {
        method: "PUT", body: JSON.stringify({ shortlist, episode_id: planEpisode?.id }),
      });
      await refreshEpisodes();
      setSaved("Interview plan saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save the interview plan.");
    } finally {
      setPlanBusy(false);
    }
  };

  const resumeInterviewPlan = async () => {
    if (planBusy || !scopeReady) return;
    setPlanBusy(true);
    setSaved("");
    setErrorMsg(null);
    try {
      const scope = episodeScope(activeEpisode);
      const latest = scope ? await apiFetch<EpisodeSession>("/episodes/" + scope.id) : null;
      const plan = latest?.research_report_id
        ? await apiFetch<SavedReport>("/guests/report/" + latest.research_report_id)
        : !scope
          ? (await apiFetch<SavedReport[]>("/guests/reports")).find((row) => Array.isArray(row.analysis_raw?.shortlist))
          : undefined;
      if (!plan?.analysis_raw) {
        setSaved(scope ? "No saved interview plan for this episode." : "No saved standalone interview plans.");
        return;
      }
      setReportId(plan.id);
      setPlanEpisode(scope);
      setSelectedCategory("All");
      setEditingId(null);
      setDossier(plan.analysis_raw);
      setShortlist(latest?.selected_questions_json ?? plan.analysis_raw.shortlist ?? []);
      setSaved("Interview plan loaded.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load the interview plan.");
    } finally {
      setPlanBusy(false);
    }
  };

  const copyShortlistMarkdown = async () => {
    if (!dossier) return;
    const lines = [
      `# Interview Plan: ${dossier.guest_name || name}`,
      dossier.company ? `**Affiliation:** ${dossier.company}` : "",
      "",
      "## Interview Shortlist",
      ...shortlist.map((s, i) => `${i + 1}. [${s.category}] ${s.text}`),
      "",
      "## Verified Background & Sources",
      ...(dossier.verified_background || []).map(
        (b) => `- ${b.fact}${b.source_url ? ` (${b.source_url})` : ""}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.filter(Boolean).join("\n"));
      setCopiedKey("shortlist");
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setErrorMsg("Clipboard unavailable. Download the JSON plan instead.");
    }
  };

  const exportPlanJson = () => {
    if (!dossier) return;
    const payload = {
      guest: dossier.guest_name || name,
      execution_mode: dossier.execution_mode,
      shortlist,
      verified_background: dossier.verified_background || [],
      sources: dossier.sources || [],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(dossier.guest_name || "guest").toLowerCase().replace(/\s+/g, "-")}-interview-plan.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const categories: Array<{ category: string; questions: string[] }> = dossier?.questions || [];
  const filteredCategories =
    selectedCategory === "All"
      ? categories
      : categories.filter((c) => c.category === selectedCategory);

  return (
    <div className="space-y-6 pb-12">
      <div role="status" aria-atomic="true" className={health.runtime === "private" && episodeListStatus === "loading" ? "text-sm" : "sr-only"}>
        {health.runtime === "private" && episodeListStatus === "loading" ? "Restoring episode selection…" : ""}
      </div>
      {health.runtime === "private" && <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-surface rounded-lg px-3 py-2 text-sm" onClick={resumeInterviewPlan} disabled={!scopeReady || planBusy || loading}>Resume saved plan</button>
        {episodeListStatus === "unavailable" && <span role="alert" className="text-sm">Could not load episodes. Reload to restore your selection.</span>}
        {scopeReady && !reportId && !episodeScope(activeEpisode) && <span className="text-sm">Standalone workspace</span>}
        {reportId && <button type="button" className="btn-surface rounded-lg px-3 py-2 text-sm" onClick={saveInterviewPlan} disabled={planBusy || loading}>Save interview plan</button>}
        {reportId && <span className="text-xs text-[#686872]">{planEpisode ? "Plan for " + planEpisode.title : "Standalone plan"}</span>}
        {saved && <span role="status" className="text-sm">{saved}</span>}
      </div>}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">
            Prepare: The Interview Wall
          </h1>
          <p className="text-sm text-[#686872] mt-1">
            Good research makes better questions. Retrieved public sources stay separate from suggested angles and your editable interview shortlist.
          </p>
        </div>

        <button
          type="button"
          onClick={() => runResearch(undefined, true)}
          disabled={!canRunResearch || loading}
          className="btn-surface px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
        >
          Load Fictional Demo Guest (Maya Nair)
        </button>
      </div>

      {/* Research Intake Form */}
      <form onSubmit={(e) => runResearch(e, false)} className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 sm:p-6">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-4">
            <label htmlFor="guest-name" className="block text-xs font-medium text-[#232326] mb-1">
              Guest Name *
            </label>
            <input
              id="guest-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Fei-Fei Li, Sam Altman..."
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="guest-company" className="block text-xs font-medium text-[#232326] mb-1">
              Company / Role
            </label>
            <input
              id="guest-company"
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Optional context"
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor="guest-site" className="block text-xs font-medium text-[#232326] mb-1">
              Official Website (optional)
            </label>
            <input
              id="guest-site"
              type="url"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={!scopeReady || loading || health.runtime !== "private"}
              className="w-full btn-pink py-2.5 px-4 rounded-xl text-xs font-semibold disabled:opacity-50"
            >
              {loading ? "Gathering..." : "Build Wall"}
            </button>
          </div>
        </div>
      </form>

      {/* Honest Error State */}
      {errorMsg && (
        <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => runResearch(undefined, true)}
            className="btn-surface px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0"
          >
            Try Curated Demo Instead
          </button>
        </div>
      )}

      {/* Empty State */}
      {!dossier && !loading && (
        <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-10 text-center space-y-3">
          <h2 className="font-heading text-lg font-bold text-[#232326]">Your interview board is clear</h2>
          <p className="text-xs text-[#686872] max-w-lg mx-auto leading-relaxed">
            Enter a guest above to pull available public sources (Wikipedia or the supplied site) and organize a compact question shortlist—or open the fictional Maya Nair demo board.
          </p>
        </div>
      )}

      {/* Loaded Interview Wall */}
      {dossier && (
        <div className="space-y-6">
          {/* Status & Provenance Banner */}
          <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="font-heading text-xl font-bold text-[#232326]">
                  {dossier.guest_name || name}
                </h2>
                {dossier.company && <span className="text-xs text-[#686872]">• {dossier.company}</span>}
                <ModeBadge mode={dossier.execution_mode} />
              </div>
              {dossier.notice && <p className="text-xs text-[#686872]">{dossier.notice}</p>}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={copyShortlistMarkdown}
                className="btn-surface px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"
              >
                {copiedKey === "shortlist" ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === "shortlist" ? "Copied Plan" : "Copy Shortlist (MD)"}</span>
              </button>
              <button
                type="button"
                onClick={exportPlanJson}
                className="btn-graphite px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          {dossier.status === "insufficient_sources" && (
            <div className="p-4 rounded-2xl bg-[#FFF1EC] border border-[#FFD3C4] text-xs text-[#A83812]">
              No verified public sources were found for this guest, so factual biography and timeline fields remain empty. You can still use the 50-question interview bank below to plan custom prompts.
            </div>
          )}

          {/* Editorial Wall: Left (Factual Research + Sources) | Right (Shortlist + AI Angles) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Factual Research Column (Lavender classification) */}
            <div className="lg:col-span-7 space-y-5">
              <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
                  <div className="flex items-center gap-2">
                    <BookCheck className="w-4 h-4 text-[#4A3293]" />
                    <h3 className="font-heading text-base font-bold text-[#232326]">
                      Factual Research &amp; Sources
                    </h3>
                  </div>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#F3EFFD] text-[#4A3293]">
                    Source-Grounded
                  </span>
                </div>

                {dossier.summary ? (
                  <p className="text-sm text-[#232326] leading-relaxed">{dossier.summary}</p>
                ) : (
                  <p className="text-xs text-[#686872] italic">No verified summary available.</p>
                )}

                {(dossier.verified_background || []).length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <h4 className="text-xs font-semibold text-[#686872]">Verified Background</h4>
                    <ul className="space-y-2">
                      {dossier.verified_background.map((item, idx: number) => (
                        <li key={idx} className="p-3 rounded-xl bg-[#F4F4F6] text-xs text-[#232326] space-y-1">
                          <p className="leading-relaxed">{item.fact}</p>
                          <div className="flex items-center gap-2 text-[11px] text-[#4A3293]">
                            <span>Source: {item.source_label}</span>
                            {item.source_url && (
                              <a
                                href={item.source_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 underline font-medium"
                              >
                                <span>Open</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(dossier.career_timeline || []).length > 0 && (
                  <div className="space-y-2.5 pt-2">
                    <h4 className="text-xs font-semibold text-[#686872]">Career Timeline</h4>
                    <div className="space-y-2 border-l-2 border-[#AD94F5] pl-4">
                      {dossier.career_timeline.map((t, i: number) => (
                        <div key={i} className="text-xs">
                          <span className="font-mono font-semibold text-[#4A3293] mr-2">{t.year}</span>
                          <span className="text-[#232326]">{t.event}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(dossier.sources || []).length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#E2E2E8]">
                    <h4 className="text-xs font-semibold text-[#686872]">Source Material ({dossier.sources.length})</h4>
                    <ul className="space-y-1.5">
                      {dossier.sources.map((src, i: number) => (
                        <li key={i} className="text-xs flex items-center justify-between gap-2">
                          <span className="text-[#232326] min-w-0">{src.title}{src.snippet && <span className="block text-[#686872]">{src.snippet}</span>}</span>
                          {src.url ? (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[#B8205A] font-medium shrink-0 inline-flex items-center gap-1 hover:underline"
                            >
                              <span>Link</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-[11px] text-[#686872] shrink-0">Demo note</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {/* AI-Generated Themes & Discussion Angles */}
              <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#A83812]" />
                    <h3 className="font-heading text-base font-bold text-[#232326]">
                      Themes &amp; Discussion Angles
                    </h3>
                  </div>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#FFF1EC] text-[#A83812]">
                    Editorial Suggestions
                  </span>
                </div>

                {dossier.podcast_brief && (
                  <p className="text-xs text-[#232326] bg-[#F4F4F6] p-3 rounded-xl leading-relaxed">
                    {dossier.podcast_brief}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <h4 className="text-xs font-semibold text-[#686872] mb-2">Relevant Themes</h4>
                    <ul className="space-y-1.5">
                      {(dossier.themes || []).map((th: string, i: number) => (
                        <li key={i} className="text-xs px-2.5 py-1.5 rounded-lg bg-[#F3EFFD] text-[#4A3293] font-medium">
                          {th}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-[#686872] mb-2">Interesting Angles</h4>
                    <ul className="space-y-1.5 text-xs text-[#232326]">
                      {(dossier.discussion_angles || []).map((ang: string, i: number) => (
                        <li key={i} className="p-2 rounded-lg bg-[#FFF1EC] text-[#A83812]">
                          {ang}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>
            </div>

            {/* Right Column: Compact Editable Interview Shortlist */}
            <aside className="lg:col-span-5">
              <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4 sticky top-4">
                <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
                  <div>
                    <h3 className="font-heading text-base font-bold text-[#232326]">Interview Shortlist</h3>
                    <p className="text-xs text-[#686872]">Your final run-of-show questions (reorder &amp; edit).</p>
                  </div>
                  <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-[#232326] text-[#FFFFFF]">
                    {shortlist.length}
                  </span>
                </div>

                {shortlist.length === 0 ? (
                  <p className="text-xs text-[#686872] py-6 text-center">
                    Pick questions from the 50-question bank below or add your own.
                  </p>
                ) : (
                  <ol className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {shortlist.map((item, idx) => (
                      <li key={item.id} className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-[#4A3293] bg-[#F3EFFD] px-2 py-0.5 rounded">
                            {idx + 1}. {item.category}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveShortlist(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move question up"
                              className="p-1 rounded hover:bg-[#FFFFFF] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveShortlist(idx, 1)}
                              disabled={idx === shortlist.length - 1}
                              aria-label="Move question down"
                              className="p-1 rounded hover:bg-[#FFFFFF] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setShortlist((prev) => prev.filter((s) => s.id !== item.id))}
                              aria-label="Remove from shortlist"
                              className="p-1 rounded hover:bg-[#FFFFFF] text-[#686872] hover:text-[#991B1B]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {editingId === item.id ? (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              aria-label="Edit interview question"
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              className="w-full p-2 rounded-lg border border-[#E2E2E8] bg-[#FFFFFF] text-xs"
                            />
                            <div className="flex justify-end gap-2">
                              <button type="button" onClick={() => setEditingId(null)} className="text-xs text-[#686872]">
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEdit(item.id)}
                                className="btn-pink px-2.5 py-1 rounded text-xs"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditDraft(item.text);
                            }}
                            className="text-left text-xs text-[#232326] leading-relaxed hover:text-[#B8205A] w-full"
                            title="Click to edit question"
                          >
                            {item.text}
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                )}

                {/* Add Custom Question */}
                <div className="flex gap-2 pt-2 border-t border-[#E2E2E8]">
                  <input
                    type="text"
                    value={customQuestion}
                    onChange={(e) => setCustomQuestion(e.target.value)}
                    aria-label="Custom interview question"
                    placeholder="Add custom interview question..."
                    className="flex-1 px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs"
                  />
                  <button
                    type="button"
                    onClick={addCustomToShortlist}
                    className="btn-graphite px-3 py-2 rounded-lg text-xs inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </section>
            </aside>
          </div>

          {/* 50-Question Bank (Filterable, Secondary Density) */}
          <section aria-labelledby="question-bank-heading" className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E2E8] pb-3">
              <div>
                <h3 id="question-bank-heading" className="font-heading text-base font-bold text-[#232326]">
                  Full Question Bank (Select into Shortlist)
                </h3>
                <p className="text-xs text-[#686872]">
                  Generated interview suggestions organized by category. Filter to focus on one dimension at a time.
                </p>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("All")}
                  className={`px-3 py-1 rounded-full text-xs whitespace-nowrap border ${
                    selectedCategory === "All"
                      ? "bg-[#232326] text-[#FFFFFF] border-[#232326]"
                      : "bg-[#F4F4F6] text-[#686872] border-[#E2E2E8]"
                  }`}
                >
                  All ({categories.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.category}
                    type="button"
                    aria-pressed={selectedCategory === cat.category}
                    onClick={() => setSelectedCategory(cat.category)}
                    className={`px-3 py-1 rounded-full text-xs whitespace-nowrap border ${
                      selectedCategory === cat.category
                        ? "bg-[#232326] text-[#FFFFFF] border-[#232326]"
                        : "bg-[#F4F4F6] text-[#686872] border-[#E2E2E8]"
                    }`}
                  >
                    {cat.category}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCategories.map((cat) => (
                <div key={cat.category} className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-heading text-sm font-bold text-[#232326]">{cat.category}</h4>
                    <span className="text-[11px] font-mono text-[#686872]">{cat.questions.length} prompts</span>
                  </div>
                  <ul className="space-y-2">
                    {cat.questions.map((q, qIdx) => {
                      const inList = shortlist.some((s) => s.text === q);
                      return (
                        <li key={qIdx} className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E2E2E8] flex items-start justify-between gap-2">
                          <span className="text-xs text-[#232326] leading-relaxed">{q}</span>
                          <button
                            type="button"
                            onClick={() => toggleInShortlist(cat.category, q)}
                            className={`px-2 py-1 rounded text-[11px] font-medium shrink-0 ${
                              inList
                                ? "bg-[#F43F85] text-[#FFFFFF]"
                                : "bg-[#F4F4F6] text-[#232326] hover:bg-[#EAEAEF]"
                            }`}
                          >
                            {inList ? "Added" : "+ Plan"}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
