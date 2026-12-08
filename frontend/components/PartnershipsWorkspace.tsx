"use client";

import React, { useState } from "react";
import { Copy, Check, ExternalLink, AlertTriangle, Calculator } from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { apiFetch } from "@/lib/api";
import { ModeBadge } from "./ModeBadge";

export function PartnershipsWorkspace() {
  const { activeEpisode } = useEpisode();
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
  const [result, setResult] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<"email" | "followup" | "linkedin" | "concepts" | "agenda">("email");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const generateDraft = async (e?: React.FormEvent, useDemo = false) => {
    if (e) e.preventDefault();
    if (!useDemo && !brandName.trim()) return;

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
      const res = await apiFetch<any>("/sponsors/outreach", {
        method: "POST",
        body: JSON.stringify({
          brand_name: useDemo ? "FieldTone Acoustic Panels" : brandName.trim(),
          brand_website: useDemo ? undefined : brandWebsite.trim() || undefined,
          campaign_goal: campaignGoal.trim() || undefined,
          target_guest: targetGuest.trim() || activeEpisode?.guest_name || undefined,
          audience_metrics: audienceMetrics,
          use_demo: useDemo,
        }),
      });
      setResult(res);
    } catch (err) {
      if (useDemo) {
        setResult({
          execution_mode: "demo",
          is_sample: true,
          notice: "Curated fictional demo sponsor package (offline preview). Never sent automatically.",
          verified_brand_facts: {
            scrape_status: "demo",
            source_url: null,
            facts: ["Fictional demo sponsor: portable acoustic baffles and desk isolation stands for home podcast studios."],
            note: "Curated fictional demo sponsor — no live external site scraped.",
          },
          metrics_calculation: {
            has_user_metrics: true,
            summary: "Hypothetical planning math from demo inputs (18,000 monthly reach × $22 CPM).",
            breakdown: [
              { label: "Demo monthly reach input", value: "18,000 downloads", formula: "Demo input" },
              { label: "Calculated fee at $22 CPM", value: "$396.00", formula: "(18,000 / 1,000) × $22.00" },
            ],
          },
          brand_overview: "FieldTone Acoustic Panels (fictional demo) builds compact desk acoustic baffles for independent podcasters.",
          audience_alignment: "Qualitative alignment: Episode 014 with Maya Nair directly covers room reflections and home recording setups.",
          cold_email:
            "Subject: Episode 014 partnership note — room acoustics & FieldTone\n\nHi FieldTone Team,\n\nWe just recorded Ep. 014 with Maya Nair covering why room reflections matter more than mic specs in home studios.\n\nIf you're open to testing a 60-second host-read integration alongside the episode release, I'd love to share our show outline and dates.\n\nBest,\n[Your Name]",
          follow_up_email: "Subject: Re: Episode 014 partnership note\n\nHi FieldTone Team — quick follow-up in case host-read slots for this month are still open.",
          linkedin_message: "Hi FieldTone team — we have an upcoming episode on home studio acoustics that lines up naturally with your desk baffles. Open to seeing the outline?",
          partnership_concepts: [
            "60-second mid-roll host read tying directly into the room-treatment segment.",
            "Show-notes link with dedicated UTM parameter.",
            "Companion short clip mention.",
          ],
          meeting_agenda: [
            "1. Confirm campaign goal and CTA.",
            "2. Review episode outline and host-read angle.",
            "3. Align on UTM/promo tracking.",
            "4. Set recording & publish dates.",
          ],
        });
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Could not draft partnership package.");
      }
    } finally {
      setLoading(false);
    }
  };

  const copyText = (txt: string, key: string) => {
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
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
          <button type="submit" disabled={loading || !brandName.trim()} className="btn-pink px-5 py-2.5 rounded-xl text-xs">
            {loading ? "Drafting..." : "Draft Outreach Package"}
          </button>
        </div>
      </form>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] flex items-center gap-2">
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
                <h2 className="font-heading text-sm font-bold text-[#232326]">Brand Facts vs Suggestions</h2>
                <ModeBadge mode={result.execution_mode} />
              </div>

              <div className="p-3 rounded-xl bg-[#F3EFFD] space-y-1.5 text-xs">
                <div className="flex items-center justify-between font-semibold text-[#4A3293]">
                  <span>Retrieved Website Facts</span>
                  {result.verified_brand_facts?.source_url && (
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
                {(result.verified_brand_facts?.facts || []).length > 0 ? (
                  <ul className="space-y-1 text-[#232326]">
                    {result.verified_brand_facts.facts.map((f: string, i: number) => (
                      <li key={i}>• {f}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#686872]">{result.verified_brand_facts?.note || "No live website facts retrieved."}</p>
                )}
              </div>

              <div className="p-3 rounded-xl bg-[#FFF1EC] space-y-1 text-xs">
                <span className="font-semibold text-[#A83812] block">Alignment Hypothesis (AI / Template)</span>
                <p className="text-[#232326] leading-relaxed">{result.audience_alignment}</p>
              </div>

              <div className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-2 text-xs">
                <span className="font-semibold text-[#232326] block">Metrics &amp; Rate Math</span>
                <p className="text-[11px] text-[#686872]">{result.metrics_calculation?.summary}</p>
                {(result.metrics_calculation?.breakdown || []).map((b: any, i: number) => (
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
            <div role="tablist" aria-label="Outreach formats" className="flex items-center gap-1 border-b border-[#E2E2E8] overflow-x-auto text-xs">
              {[
                { id: "email", label: "Cold Email Draft" },
                { id: "followup", label: "Follow-Up" },
                { id: "linkedin", label: "Direct Note" },
                { id: "concepts", label: "Partnership Ideas" },
                { id: "agenda", label: "Call Agenda" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  onClick={() => setActiveTab(t.id as any)}
                  className={`px-3 py-2 whitespace-nowrap font-medium ${activeTab === t.id ? "text-[#232326]" : "text-[#686872]"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {activeTab === "email" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#686872]">Review &amp; edit before copying to your email client</span>
                  <button
                    type="button"
                    onClick={() => copyText(result.cold_email || "", "em")}
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "em" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "em" ? "Copied" : "Copy Draft"}</span>
                  </button>
                </div>
                <textarea
                  rows={11}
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
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "fu" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "fu" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={7}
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
                    className="text-[#F43F85] font-medium inline-flex items-center gap-1"
                  >
                    {copiedKey === "li" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === "li" ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <textarea
                  rows={5}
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
          </section>
        </div>
      )}
    </div>
  );
}
