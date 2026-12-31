"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, apiRequest } from "@/lib/api";
import { useEpisode } from "@/lib/episodeContext";

interface Settings {
  runtime: "private" | "public-demo";
  gemini?: {
    status: string;
    model: string;
    masked_key: string | null;
    checked_at: string | null;
    storage: "session" | "windows-credential-manager";
    persistent_storage_available: boolean;
    storage_notice: string | null;
  };
}

export default function SettingsPage() {
  const { health, refreshHealth, refreshEpisodes, setActiveEpisode, setRepurposeSourceText, setJumpTarget } = useEpisode();
  const [status, setStatus] = useState<Settings>();
  const [key, setKey] = useState("");
  const [model, setModel] = useState("gemini-flash-latest");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deletePhrase, setDeletePhrase] = useState("");

  const load = useCallback(async () => {
    const result = await apiFetch<Settings>("/settings");
    setStatus(result);
    if (result.gemini) setModel(result.gemini.model);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load).catch((err: Error) => setError(err.message));
  }, [load]);

  async function perform(action: () => Promise<void>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The request failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function changeConnection(path: string, method: string, success: string, body?: string) {
    void perform(async () => {
      try {
        await apiFetch(path, { method, body });
      } finally {
        setKey("");
        setRemember(false);
        await load().catch(() => undefined);
      }
    }, success);
  }

  function exportWorkspace() {
    void perform(async () => {
      const response = await apiRequest("/workspace/export");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "podcastos-workspace.json";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "Workspace export downloaded.");
  }

  function deleteWorkspace() {
    void perform(async () => {
      await apiFetch("/workspace", { method: "DELETE", body: JSON.stringify({ confirmation: deletePhrase }) });
      setActiveEpisode(null);
      setRepurposeSourceText("");
      setJumpTarget(null);
      setDeletePhrase("");
      setKey("");
      setRemember(false);
      await Promise.all([load(), refreshEpisodes()]);
    }, "Workspace cleared.");
  }

  const gemini = status?.gemini;
  const remembered = gemini?.storage === "windows-credential-manager";
  const demo = status?.runtime === "public-demo";
  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-3xl font-extrabold">Settings &amp; Connectivity</h1>
          <p className="mt-1 text-sm text-[#686872]">{demo ? "Read-only fictional demo" : "Private installation"}</p>
        </div>
        <button disabled={busy} type="button" className="btn-surface px-4 py-2 rounded-xl text-sm"
          onClick={() => perform(async () => { await refreshHealth(); await load(); }, "Settings refreshed.")}>Recheck Health</button>
      </div>
      {busy && <p role="status" className="text-sm">Working…</p>}
      {message && <p role="status" className="text-sm text-green-800">{message}</p>}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <section className="bg-white border border-[#E2E2E8] rounded-2xl p-6 space-y-2">
        <h2 className="font-bold">Service health</h2>
        <p className="text-sm">{health.reachable ? "Connected" : "Backend unavailable"} · {health.search_engine || "Search status unavailable"}</p>
        {demo && <p className="text-sm">Install PodcastOS locally to import and save your data or connect Gemini.</p>}
      </section>
      {gemini && (
        <>
          <section className="bg-white border border-[#E2E2E8] rounded-2xl p-6 space-y-4">
            <h2 className="font-bold">Gemini connection</h2>
            <p className="text-sm">Status {gemini.status} · {gemini.model} {gemini.masked_key}</p>
            {gemini.checked_at && <p className="text-xs">Last checked {new Date(gemini.checked_at).toLocaleString()}</p>}
            <p className="text-sm">Repurpose can use Gemini on request. Clip selection and transcript search stay local.</p>
            <p className="text-sm">
              {remembered
                ? "Key storage: Windows Credential Manager for this workspace. Test the key after a backend restart."
                : "Key storage: session only. The key clears on backend restart."}
            </p>
            {gemini.storage_notice && <p className="text-sm">{gemini.storage_notice}</p>}
            <p className="text-sm">Keep sensitive material in local mode. Read the <a href="https://ai.google.dev/gemini-api/terms" className="underline">Gemini API terms</a> before sending text.</p>
            <form className="space-y-3" onSubmit={(event) => {
              event.preventDefault();
              changeConnection("/settings/gemini", "PUT", "Gemini verified for Repurpose.", JSON.stringify({ key, model, remember }));
            }}>
              <label className="block text-sm">Gemini model ID
                <input required className="block w-full rounded-lg border p-2" value={model} onChange={(e) => setModel(e.target.value)} maxLength={100} />
              </label>
              <label className="block text-sm">Gemini API key
                <input required type="password" autoComplete="off" className="block w-full rounded-lg border p-2" value={key}
                  onChange={(e) => setKey(e.target.value)} minLength={20} maxLength={200} />
              </label>
              {gemini.persistent_storage_available && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                  Remember this key in Windows Credential Manager
                </label>
              )}
              {remembered && !remember && <p className="text-sm">A verified replacement with session storage removes the saved entry.</p>}
              <div className="flex flex-wrap gap-2 text-sm">
                <button disabled={busy || !key} className="btn-pink px-4 py-2 rounded-xl" type="submit">
                  {gemini.masked_key ? "Replace and verify key" : "Connect and verify key"}
                </button>
                <button disabled={busy || !gemini.masked_key} className="btn-surface px-4 py-2 rounded-xl" type="button"
                  onClick={() => changeConnection("/settings/gemini/test", "POST", "Gemini connection verified.")}>Test key</button>
                <button disabled={busy || (!gemini.masked_key && !remembered)} className="btn-surface px-4 py-2 rounded-xl" type="button"
                  onClick={() => changeConnection("/settings/gemini", "DELETE", "Gemini disconnected.")}>Disconnect</button>
              </div>
            </form>
          </section>
          <section className="bg-white border border-[#E2E2E8] rounded-2xl p-6 space-y-3">
            <h2 className="font-bold">Workspace data</h2>
            <p className="text-sm">Workspace data stays on this machine until you delete it. Store exports and backups where you control access.</p>
            <button disabled={busy} type="button" className="btn-surface px-4 py-2 rounded-xl text-sm" onClick={exportWorkspace}>Export workspace JSON</button>
            <label className="block text-sm">Type DELETE to clear the workspace
              <input className="block rounded-lg border p-2 mt-1" value={deletePhrase} onChange={(e) => setDeletePhrase(e.target.value)} />
            </label>
            <button disabled={busy || deletePhrase !== "DELETE"} type="button" className="btn-surface px-4 py-2 rounded-xl text-sm" onClick={deleteWorkspace}>Delete workspace data</button>
          </section>
        </>
      )}
    </div>
  );
}
