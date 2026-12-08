"use client";

import React, { useState, useEffect } from "react";
import { RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useEpisode } from "@/lib/episodeContext";
import { ModeBadge } from "@/components/ModeBadge";

export default function SettingsPage() {
  const { health, refreshHealth } = useEpisode();
  const [settingsStatus, setSettingsStatus] = useState<any | null>(null);
  const [geminiKey, setGeminiKey] = useState("");
  const [tavilyKey, setTavilyKey] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadSettings = async () => {
    await refreshHealth();
    try {
      const s = await apiFetch<any>("/settings");
      setSettingsStatus(s);
    } catch {
      setSettingsStatus(null);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const saveRuntimeKey = async (key: string, value: string) => {
    setMsg(null);
    setErrMsg(null);
    try {
      const res = await apiFetch<any>("/settings", {
        method: "POST",
        body: JSON.stringify({ key, value }),
      });
      setMsg(res.message);
      await loadSettings();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Could not save setting.");
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#232326]">Settings &amp; Connectivity</h1>
          <p className="text-sm text-[#686872] mt-1">
            Inspect API proxy health, server-side provider status, and deployment configuration. Credentials stay strictly server-side.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSettings}
          className="btn-surface px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Recheck Health</span>
        </button>
      </div>

      {/* Live Health Panel */}
      <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#E2E2E8] pb-3">
          <h2 className="font-heading text-base font-bold text-[#232326]">Service Health</h2>
          <ModeBadge mode={health.reachable ? health.execution_mode : "unavailable"} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-1">
            <div className="text-[#686872]">FastAPI Proxy</div>
            <div className="font-semibold text-[#232326] flex items-center gap-1.5">
              {health.reachable ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                  <span>Connected</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-[#EF4444]" />
                  <span>Unreachable</span>
                </>
              )}
            </div>
            <div className="text-[11px] text-[#686872]">{health.message || "Proxied via /api/backend"}</div>
          </div>

          <div className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-1">
            <div className="text-[#686872]">ChromaDB Index</div>
            <div className="font-semibold text-[#232326]">{health.chromadb || "Unavailable"}</div>
            <div className="text-[11px] font-mono text-[#686872]">
              {health.indexed_passages ?? 0} passages indexed
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-1">
            <div className="text-[#686872]">Gemini API Key</div>
            <div className="font-semibold text-[#232326]">
              {health.gemini_configured ? "Configured (Server-Side)" : "Not Set"}
            </div>
            <div className="text-[11px] font-mono text-[#686872]">
              {settingsStatus?.gemini_model || "gemini-flash-latest"}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] space-y-1">
            <div className="text-[#686872]">Tavily Web Search</div>
            <div className="font-semibold text-[#232326]">
              {health.tavily_configured ? "Configured (Server-Side)" : "Not Set (Wikipedia fallback)"}
            </div>
            <div className="text-[11px] text-[#686872]">
              {settingsStatus?.auth_status || "Session-scoped"}
            </div>
          </div>
        </div>
      </section>

      {/* Server-side Env Instructions */}
      <section className="bg-[#FFFFFF] border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
        <h2 className="font-heading text-base font-bold text-[#232326]">Environment &amp; Security Configuration</h2>
        <p className="text-xs text-[#686872] leading-relaxed">
          API keys (<code>GEMINI_API_KEY</code>, <code>TAVILY_API_KEY</code>) are never stored in browser-exposed <code>NEXT_PUBLIC_*</code> variables. Configure them in <code>backend/.env</code> (local) or your Python backend host environment. On Vercel, set <code>BACKEND_API_URL</code> to point the <code>/api/backend/*</code> proxy to your hosted FastAPI server.
        </p>

        {settingsStatus?.allow_runtime_settings_write ? (
          <div className="space-y-3 pt-2 border-t border-[#E2E2E8]">
            <p className="text-xs font-medium text-[#A83812]">
              Local dev runtime key override is enabled (<code>ALLOW_RUNTIME_SETTINGS_WRITE=true</code>).
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="GEMINI_API_KEY"
                className="flex-1 px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs font-mono"
              />
              <button type="button" onClick={() => saveRuntimeKey("GEMINI_API_KEY", geminiKey)} className="btn-pink px-4 py-2 rounded-lg text-xs">
                Save Gemini Key
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="password"
                value={tavilyKey}
                onChange={(e) => setTavilyKey(e.target.value)}
                placeholder="TAVILY_API_KEY"
                className="flex-1 px-3 py-2 rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] text-xs font-mono"
              />
              <button type="button" onClick={() => saveRuntimeKey("TAVILY_API_KEY", tavilyKey)} className="btn-graphite px-4 py-2 rounded-lg text-xs">
                Save Tavily Key
              </button>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-[#F4F4F6] border border-[#E2E2E8] text-xs text-[#686872]">
            Runtime HTTP credential writes are disabled by default (<code>ALLOW_RUNTIME_SETTINGS_WRITE=false</code>) so public visitors cannot inspect or overwrite server secrets.
          </div>
        )}

        {msg && <div className="p-3 rounded-lg bg-[#ECFDF5] text-xs text-[#065F46]">{msg}</div>}
        {errMsg && <div className="p-3 rounded-lg bg-[#FEF2F2] text-xs text-[#991B1B]">{errMsg}</div>}
      </section>
    </div>
  );
}
