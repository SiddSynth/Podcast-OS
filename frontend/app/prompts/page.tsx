"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Star, Copy, Check, Pencil, Plus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useEpisode } from "@/lib/episodeContext";

const CATEGORIES = ["All", "Prepare", "Cutting Room", "Repurpose", "Partnerships", "Production"];

interface Prompt {
  id: number;
  title: string;
  prompt_text: string;
  category: string;
  tags?: string;
  is_favorite: boolean;
}

interface PromptFilter {
  category: string;
  favoritesOnly: boolean;
}

export default function PromptLibraryPage() {
  const { health } = useEpisode();
  const canWrite = health.runtime === "private" && health.reachable;
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<PromptFilter>({ category: "All", favoritesOnly: false });
  const [result, setResult] = useState<{ filter: PromptFilter; prompts?: Prompt[]; error?: string }>();
  const [revision, setRevision] = useState(0);
  const currentResult = result?.filter === filter ? result : undefined;
  const { category: selectedCategory, favoritesOnly } = filter;
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("Prepare");
  const [newText, setNewText] = useState("");

  useEffect(() => {
    const request = new AbortController();
    const params = new URLSearchParams();
    if (filter.category !== "All") params.set("category", filter.category);
    if (filter.favoritesOnly) params.set("favorite_only", "true");
    const query = params.size ? `?${params}` : "";
    apiFetch<Prompt[]>(`/prompts${query}`, { signal: request.signal }).then((prompts) => {
      if (!request.signal.aborted) setResult({ filter, prompts });
    }, (err: unknown) => {
      if (!request.signal.aborted) {
        setResult({ filter, error: err instanceof Error ? err.message : "Could not load prompts." });
      }
    });
    return () => request.abort();
  }, [filter, revision]);

  async function writePrompt(path: string, method: string, body?: string) {
    setBusy(true);
    setNotice("");
    try {
      await apiFetch(path, { method, body });
      setRevision((value) => value + 1);
      return true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not save prompt.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const toggleFavorite = (id: number) => writePrompt("/prompts/" + id + "/favorite", "PUT");

  const saveEdit = async (id: number) => {
    if (editDraft.trim() && await writePrompt("/prompts/" + id, "PUT", JSON.stringify({ prompt_text: editDraft.trim() }))) {
      setEditingId(null);
    }
  };

  const createPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newText.trim()) return;
    if (await writePrompt("/prompts", "POST", JSON.stringify({
      title: newTitle.trim(), category: newCategory, prompt_text: newText.trim(), is_favorite: false,
    }))) {
      setNewTitle("");
      setNewText("");
      setShowNewForm(false);
    }
  };

  const taskRoute = (cat: string) => {
    if (cat === "Prepare") return "/prepare";
    if (cat === "Cutting Room") return "/cutting-room";
    if (cat === "Partnerships") return "/partnerships";
    if (cat === "Production") return "/";
    return "/repurpose";
  };

  return (
    <div className="space-y-6 pb-12">
      {notice && <p role="alert">{notice}</p>}
      {currentResult?.error && <p role="alert">{currentResult.error}</p>}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">Prompt Library</h1>
          <p className="text-sm text-[#686872] mt-1">
            Editable production prompts organized by workflow stage. No synthetic popularity or performance scores.
          </p>
        </div>

        <button
          type="button"
          disabled={!canWrite || busy}
          onClick={() => setShowNewForm((prev) => !prev)}
          className="btn-pink px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Prompt</span>
        </button>
      </div>

      {showNewForm && (
        <form onSubmit={createPrompt} className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              aria-label="Prompt title"
              placeholder="Prompt title"
              className="px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
            />
            <select
              aria-label="Prompt category"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
            >
              {CATEGORIES.filter((c) => c !== "All").map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            required
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            aria-label="Prompt instruction"
            placeholder="Write your prompt instruction..."
            className="w-full p-3 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNewForm(false)} className="btn-surface px-3 py-1.5 rounded-lg text-xs">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn-pink px-4 py-1.5 rounded-lg text-xs">
              Save Prompt
            </button>
          </div>
        </form>
      )}

      {/* Filter Row */}
      <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              disabled={busy}
              aria-pressed={selectedCategory === c}
              onClick={() => { if (c !== selectedCategory) setFilter({ ...filter, category: c }); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border ${
                selectedCategory === c
                  ? "bg-[#232326] text-[#FFFFFF] border-[#232326]"
                  : "bg-[#F4F4F6] text-[#686872] border-[#E2E2E8]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => setFilter({ ...filter, favoritesOnly: !favoritesOnly })}
          aria-pressed={favoritesOnly}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 ${
            favoritesOnly
              ? "bg-[#FFF1EC] border-[#FFD3C4] text-[#A83812]"
              : "bg-[#F4F4F6] border-[#E2E2E8] text-[#686872]"
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          <span>{favoritesOnly ? "Bookmarked Only" : "Show Bookmarked"}</span>
        </button>
      </div>

      {/* Prompt Cards */}
      {!currentResult && <p role="status" className="text-sm text-[#686872]">Loading prompts…</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy={!currentResult}>
        {currentResult?.prompts?.map((p) => (
          <div key={p.id} className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#F3EFFD] text-[#4A3293]">
                  {p.category}
                </span>
                <button
                  type="button"
                  disabled={!canWrite || busy}
                  onClick={() => toggleFavorite(p.id)}
                  aria-label="Toggle bookmark"
                  aria-pressed={p.is_favorite}
                  className={p.is_favorite ? "text-[#FF8257]" : "text-[#686872]"}
                >
                  <Star className="w-4 h-4" fill={p.is_favorite ? "currentColor" : "none"} />
                </button>
              </div>

              <h2 className="font-heading text-base font-bold text-[#232326]">{p.title}</h2>

              {editingId === p.id ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={editDraft}
                    aria-label="Edit prompt text"
                    onChange={(e) => setEditDraft(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditingId(null)} className="text-xs text-[#686872]">
                      Cancel
                    </button>
                    <button type="button" disabled={busy} onClick={() => saveEdit(p.id)} className="btn-pink px-3 py-1 rounded text-xs">
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#232326] bg-[#F4F4F6] p-3 rounded-xl border border-[#E2E2E8] leading-relaxed">
                  {p.prompt_text}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#E2E2E8] text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(p.prompt_text);
                      setCopiedId(p.id);
                      setTimeout(() => setCopiedId(null), 1800);
                    } catch {
                      setNotice("Clipboard unavailable. Copy the prompt text manually.");
                    }
                  }}
                  className="btn-surface px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1"
                >
                  {copiedId === p.id ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === p.id ? "Copied" : "Copy"}</span>
                </button>
                <button
                  type="button"
                  disabled={!canWrite || busy}
                  onClick={() => {
                    setEditingId(p.id);
                    setEditDraft(p.prompt_text);
                  }}
                  className="btn-surface px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit</span>
                </button>
              </div>

              <Link href={taskRoute(p.category)} className="text-xs font-semibold text-[#B8205A] hover:underline">
                Open {p.category === "Production" ? "Studio" : p.category} →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
