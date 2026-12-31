"use client";

import React, { useState, useEffect } from "react";
import { apiFetch } from "@/lib/api";

interface Analytics {
  total_episodes: number | null;
  measured_runs: number | null;
  unavailable?: boolean;
  avg_latency_ms: number | null;
  token_usage: number | null;
  token_usage_measured: boolean;
  estimated_api_cost: number | null;
  mode_breakdown: Record<string, number>;
}

export default function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Analytics>("/analytics")
      .then((res) => setData(res))
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Backend telemetry unavailable."));
  }, []);

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">Analytics</h1>
        <p className="text-sm text-[#686872] mt-1">
          Honest workspace counts and measured latencies. Unmeasured provider tokens and billing costs are reported as unavailable rather than estimated.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="p-4 rounded-2xl bg-[#FFF1EC] border border-[#FFD3C4] text-xs text-[#A83812]">
          {errorMsg}
        </div>
      )}
      {!data && !errorMsg && <p role="status" className="text-sm text-[#686872]">Loading workspace analytics…</p>}

      {/* Measured Counters Strip */}
      {data && <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E2E2E8]">
          <div className="p-5 space-y-1">
            <div className="text-xs text-[#686872]">Episode Sessions</div>
            <div className="font-heading text-2xl font-bold text-[#232326] tabular-nums">
              {data?.total_episodes ?? "—"}
            </div>
            <div className="text-[11px] text-[#686872]">{data?.unavailable ? "Private installation only" : "Workspace database records"}</div>
          </div>
          <div className="p-5 space-y-1">
            <div className="text-xs text-[#686872]">Measured Pipeline Runs</div>
            <div className="font-heading text-2xl font-bold text-[#232326] tabular-nums">
              {data?.measured_runs ?? "—"}
            </div>
            <div className="text-[11px] text-[#686872]">
              Avg latency: {data?.avg_latency_ms !== null && data?.avg_latency_ms !== undefined ? `${data.avg_latency_ms} ms` : "Unavailable"}
            </div>
          </div>
          <div className="p-5 space-y-1">
            <div className="text-xs text-[#686872]">Provider Token Usage</div>
            <div className="font-heading text-2xl font-bold text-[#232326] tabular-nums">
              {data?.token_usage_measured && data?.token_usage !== null ? data.token_usage.toLocaleString() : "Unavailable"}
            </div>
            <div className="text-[11px] text-[#686872]">
              {data?.token_usage_measured ? "Measured from Gemini usage metadata" : "Only recorded on live Gemini calls"}
            </div>
          </div>
          <div className="p-5 space-y-1">
            <div className="text-xs text-[#686872]">API Cost</div>
            <div className="font-heading text-2xl font-bold text-[#232326] tabular-nums">
              {data?.estimated_api_cost !== null && data?.estimated_api_cost !== undefined ? `$${data.estimated_api_cost}` : "Unavailable"}
            </div>
            <div className="text-[11px] text-[#686872]">No billing telemetry attached</div>
          </div>
        </div>
      </section>}

      {data && <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-3">
          <h2 className="font-heading text-base font-bold text-[#232326] border-b border-[#E2E2E8] pb-2.5">
            Execution Mode Breakdown
          </h2>
          {Object.keys(data.mode_breakdown || {}).length === 0 ? (
            <p className="text-xs text-[#686872] py-6">{data?.unavailable ? "Telemetry is unavailable in the fictional demo." : "No workflow runs recorded yet."}</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {Object.entries(data.mode_breakdown).map(([mode, count]) => (
                <li key={mode} className="flex items-center justify-between p-3 rounded-xl bg-[#F4F4F6]">
                  <span className="font-medium text-[#232326] capitalize">{mode}</span>
                  <span className="font-mono font-bold text-[#232326]">{String(count)} runs</span>
                </li>
              ))}
            </ul>
          )}
        </section>

      </div>}
    </div>
  );
}
