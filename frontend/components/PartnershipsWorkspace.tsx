"use client";

import React, { useState } from "react";
import { Copy, Check, ExternalLink, AlertTriangle, Calculator } from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { apiFetch } from "@/lib/api";
import { ModeBadge } from "./ModeBadge";
import { handleTabKeys, TabPanels, tabProps } from "@/lib/tabKeyboard";

const OUTREACH_FORMATS = [
  { id: "email", label: "Cold Email Draft" },
  { id: "followup", label: "Follow-Up" },
  { id: "linkedin", label: "Direct Note" },
  { id: "concepts", label: "Partnership Ideas" },
  { id: "agenda", label: "Call Agenda" },
] as const;

interface PartnershipDraft {
  execution_mode: string;
  verified_brand_facts?: { scrape_status?: string; source_url?: string | null; facts: string[]; note?: string };
  metrics_calculation?: { summary?: string; breakdown: { label: string; value: string; formula?: string }[] };
  brand_overview?: string;
  audience_alignment: string;
  cold_email: string;
  follow_up_email: string;
  linkedin_message: string;
  partnership_concepts: string[];
  meeting_agenda: string[];
}

export function PartnershipsWorkspace() {
  const { activeEpisode, health } = useEpisode();
  const [brandName, setBrandName] = useState("");
  const [brandWebsite, setBrandWebsite] = useState("");
  const [campaignGoal, setCampaignGoal] = useState("");
  const [targetGuest, setTargetGuest] = useState(activeEpisode?.guest_name || "");

  // Optional user-supplied genuine audience metrics
  const [showMetrics, setShowMetrics] = useState(false);
  const [monthlyDownloads, setMonthlyDownloads] = useState("");
  const [targetCpm, setTargetCpm] = useState("");
  const [estimatedCtr, setEstimatedCtr] = useState("");
  const [audienceNotes, setAudienceNotes] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<PartnershipDraft | null>(null);
  const [activeTab, setActiveTab] = useState<typeof OUTREACH_FORMATS[number]["id"]>("email");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const generateDraft = async (e?: React.FormEvent, useDemo = false) => {
    if (e) e.preventDefault();
    if (!useDemo && (!brandName.trim() || health.runtime !== "private")) return;

    setLoading(true);
    setErrorMsg(null);

    const hasAnyMetric = monthlyDownloads || targetCpm || estimatedCtr || audienceNotes;
    const audienceMetrics = hasAnyMetric
      ? {
          monthly_downloads: monthlyDownloads ? Number(monthlyDownloads) : undefined,
          target_cpm: targetCpm ? Number(targetCpm) : undefined,
          estimated_ctr_percent: estimatedCtr ? Number(estimatedCtr) : undefined,
          audience_notes: audienceNotes.trim() || undefined,
        }
      : undefined;

    try {
      const res = await apiFetch<PartnershipDraft>("/sponsors/outreach", {
        method: "POST",
        body: JSON.stringify(useDemo ? { use_demo: true, brand_name: "FieldTone Acoustic Panels" } : {
          brand_name: brandName.trim(),
          brand_website: brandWebsite.trim() || undefined,
          campaign_goal: campaignGoal.trim() || undefined,
          target_guest: targetGuest.trim() || activeEpisode?.guest_name || undefined,
          audience_metrics: audienceMetrics,
        }),
      });
      setResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not prepare partnership drafts. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const copyText = async (txt: string, key: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setErrorMsg("Clipboard unavailable. Copy the draft manually.");
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">Partnerships</h1>
          <p className="text-sm text-[#686872] mt-1">
            Inspect available brand facts, optionally run transparent CPM math from your real show metrics, and edit drafts for manual sending.
          </p>
        </div>

        <button
          type="button"
          onClick={() => generateDraft(undefined, true)}
          className="btn-surface px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
        >
          Load Fictional Demo Sponsor
        </button>
      </div>

      {/* Form */}
      <form onSubmit={(e) => generateDraft(e, false)} className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="sp-brand" className="block text-xs font-medium text-[#232326] mb-1">Brand Name *</label>
            <input
              id="sp-brand"
              type="text"
              required
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g. Riverside, Shure..."
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
            />
          </div>
          <div>
            <label htmlFor="sp-site" className="block text-xs font-medium text-[#232326] mb-1">Brand Website (public HTTPS)</label>
            <input
              id="sp-site"
              type="url"
              value={brandWebsite}
              onChange={(e) => setBrandWebsite(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm font-mono"
            />
          </div>
          <div>
            <label htmlFor="sp-goal" className="block text-xs font-medium text-[#232326] mb-1">Campaign Goal</label>
            <input
              id="sp-goal"
              type="text"
              value={campaignGoal}
              onChange={(e) => setCampaignGoal(e.target.value)}
              placeholder="e.g. Free trial signups"
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
            />
          </div>
          <div>
            <label htmlFor="sp-guest" className="block text-xs font-medium text-[#232326] mb-1">Episode / Guest Context</label>
            <input
              id="sp-guest"
              type="text"
              value={targetGuest}
              onChange={(e) => setTargetGuest(e.target.value)}
              placeholder="Optional episode context"
              className="w-full px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-sm"
            />
          </div>
        </div>

        {/* Optional User Metrics Disclosure */}
        <div className="pt-2 border-t border-[#E2E2E8]">
          <button
            type="button"
            onClick={() => setShowMetrics((prev) => !prev)}
            className="text-xs font-medium text-[#4A3293] inline-flex items-center gap-1.5 hover:underline"
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>{showMetrics ? "Hide optional show metrics" : "+ Add your real show metrics for transparent CPM math"}</span>
          </button>

          {showMetrics && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-3 p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8]">
              <div>
                <label htmlFor="m-dl" className="block text-[11px] font-medium text-[#232326] mb-1">Monthly Downloads / Views</label>
                <input
                  id="m-dl"
                  type="number"
                  min={0}
                  value={monthlyDownloads}
                  onChange={(e) => setMonthlyDownloads(e.target.value)}
                  placeholder="e.g. 12000"
                  className="w-full px-2.5 py-1.5 rounded border border-[#E2E2E8] bg-[#FFFFFF] text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="m-cpm" className="block text-[11px] font-medium text-[#232326] mb-1">Target CPM ($)</label>
                <input
                  id="m-cpm"
                  type="number"
                  min={0}
                  step="0.5"
                  value={targetCpm}
                  onChange={(e) => setTargetCpm(e.target.value)}
                  placeholder="e.g. 25"
                  className="w-full px-2.5 py-1.5 rounded border border-[#E2E2E8] bg-[#FFFFFF] text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="m-ctr" className="block text-[11px] font-medium text-[#232326] mb-1">Hypothetical CTR (%)</label>
                <input
                  id="m-ctr"
                  type="number"
                  min={0}
                  step="0.1"
                  value={estimatedCtr}
                  onChange={(e) => setEstimatedCtr(e.target.value)}
                  placeholder="e.g. 1.0"
                  className="w-full px-2.5 py-1.5 rounded border border-[#E2E2E8] bg-[#FFFFFF] text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="m-notes" className="block text-[11px] font-medium text-[#232326] mb-1">Audience Profile (Verified)</label>
                <input
                  id="m-notes"
                  type="text"
                  value={audienceNotes}
                  onChange={(e) => setAudienceNotes(e.target.value)}
                  placeholder="e.g. Audio engineers"
                  className="w-full px-2.5 py-1.5 rounded border border-[#E2E2E8] bg-[#FFFFFF] text-xs"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-[#686872]">
            PodcastOS drafts proposals for your review and never sends emails automatically.
          </span>
          <button type="submit" disabled={loading || !brandName.trim() || health.runtime !== "private"} className="btn-pink px-5 py-2.5 rounded-xl text-xs">
            {loading ? "Drafting..." : "Draft Outreach Package"}
          </button>
        </div>
      </form>

      <p role="status" className="sr-only">
        {loading ? "Creating outreach drafts." : result && !errorMsg ? "Outreach drafts ready." : ""}
      </p>
      {errorMsg && (
        <div role="alert" className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Verified Brand Facts & Transparent Metrics */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-2.5">
                <h2 className="font-heading text-sm font-bold text-[#232326]">Partnership review</h2>
                <ModeBadge mode={result.execution_mode} />
              </div>

              <div className="p-3 rounded-xl bg-[#F3EFFD] space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-[#4A3293]">
                  <span>Retrieved source material</span>
                  {result.verified_brand_facts?.scrape_status === "retrieved" && result.verified_brand_facts.source_url && (
                    <a
                      href={result.verified_brand_facts.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 underline"
                    >
                      <span>Source</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {Boolean(result.verified_brand_facts?.facts.length) ? (
                  <ul className="space-y-1 text-[#232326]">
                    {result.verified_brand_facts?.facts.map((f: string, i: number) => (
                      <li key={i}>• {f}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#686872]">{result.verified_brand_facts?.note || "No brand source material retrieved."}</p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#FFF1EC] space-y-1 text-xs">
                <span className="font-semibold text-[#A83812] block">Suggested audience alignment</span>
                <p className="text-[#232326] leading-relaxed">{result.audience_alignment}</p>
              </div>

              <div className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2 text-xs">
                <span className="font-semibold text-[#232326] block">Metrics &amp; Rate Math</span>
                <p className="text-[11px] text-[#686872]">{result.metrics_calculation?.summary}</p>
                {(result.metrics_calculation?.breakdown || []).map((b, i) => (
                  <div key={i} className="flex items-center justify-between border-t border-[#E2E2E8] pt-1.5">
                    <div>
                      <div className="font-medium text-[#232326]">{b.label}</div>
                      <div className="text-[10px] font-mono text-[#686872]">{b.formula}</div>
                    </div>
                    <span className="font-mono font-bold text-[#232326]">{b.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>

          {/* Right: Editable Outreach Drafts */}
          <section className="lg:col-span-7 bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-5 sm:p-6 space-y-4">
            <div role="tablist" onKeyDown={handleTabKeys} aria-label="Outreach formats" className="flex items-center gap-1 border-b border-[#E2E2E8] overflow-x-auto text-xs">
              {OUTREACH_FORMATS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  {...tabProps("outreach-format", t.id, activeTab)}
                  onClick={() => setActiveTab(t.id)}
                  className={`px-3 py-2 whitespace-nowrap font-medium ${activeTab === t.id ? "text-[#232326]" : "text-[#686872]"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <TabPanels group="outreach-format" tabs={OUTREACH_FORMATS.map((format) => format.id)} selected={activeTab} focusable>
            {activeTab === "email" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Review &amp; edit before copying to your email client</span>
                  <button
                    type="button"
                    onClick={() => copyText(result.cold_email || "", "em")}
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "em" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "em" ? "Copied" : "Copy Draft"}</span>
                  </button>
                </div>
                <textarea
                  rows={11}
                  aria-label="Cold email draft"
                  value={result.cold_email || ""}
                  onChange={(e) => setResult({ ...result, cold_email: e.target.value })}
                  className="w-full p-4 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm text-[#232326] leading-relaxed"
                />
              </div>
            )}

            {activeTab === "followup" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Follow-up email draft</span>
                  <button
                    type="button"
                    onClick={() => copyText(result.follow_up_email || "", "fu")}
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "fu" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "fu" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={7}
                  aria-label="Follow-up email draft"
                  value={result.follow_up_email || ""}
                  onChange={(e) => setResult({ ...result, follow_up_email: e.target.value })}
                  className="w-full p-4 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm text-[#232326]"
                />
              </div>
            )}

            {activeTab === "linkedin" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Short direct message</span>
                  <button
                    type="button"
                    onClick={() => copyText(result.linkedin_message || "", "li")}
                    className="text-[#B8205A] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "li" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "li" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={5}
                  aria-label="LinkedIn direct note"
                  value={result.linkedin_message || ""}
                  onChange={(e) => setResult({ ...result, linkedin_message: e.target.value })}
                  className="w-full p-4 rounded-xl border border-[#E2E2E8] bg-[#F4F4F6] text-sm text-[#232326]"
                />
              </div>
            )}

            {activeTab === "concepts" && (
              <ul className="space-y-2 text-xs">
                {(result.partnership_concepts || []).map((c: string, i: number) => (
                  <li key={i} className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] text-[#232326]">
                    {c}
                  </li>
                ))}
              </ul>
            )}

            {activeTab === "agenda" && (
              <ul className="space-y-2 text-xs">
                {(result.meeting_agenda || []).map((a: string, i: number) => (
                  <li key={i} className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] text-[#232326]">
                    {a}
                  </li>
                ))}
              </ul>
            )}
            </TabPanels>
          </section>
        </div>
      )}
    </div>
  );
}
