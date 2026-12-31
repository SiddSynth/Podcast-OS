"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { apiFetch, fetchBackendHealth, BackendHealth } from "./api";
import { CURATED_DEMO_EPISODE, EpisodeSession, ClipCandidate, sameClipSelection } from "./curatedDemo";

interface CuttingRoomJumpTarget {
  episodeId?: number | string;
  cueId?: string;
  episodeTitle?: string;
  timestampSec?: number | null;
  quote?: string;
}

interface EpisodeContextValue {
  episodes: EpisodeSession[];
  activeEpisode: EpisodeSession | null;
  episodeListStatus: "loading" | "ready" | "unavailable";
  setActiveEpisode: (ep: EpisodeSession | null) => void;
  applyEpisodeUpdate: (ep: EpisodeSession) => void;
  selectEpisodeById: (id: number | string) => void;
  loadCuratedDemo: () => Promise<EpisodeSession>;
  refreshEpisodes: () => Promise<void>;
  createEpisodeSession: (payload: {
    title: string;
    guest_name?: string;
    source_type: "guest" | "transcript" | "youtube" | "sample";
    youtube_url?: string;
    raw_transcript?: string;
  }) => Promise<EpisodeSession>;
  toggleShortlistClip: (clip: ClipCandidate) => Promise<void>;
  repurposeSourceText: string;
  setRepurposeSourceText: (text: string) => void;
  jumpTarget: CuttingRoomJumpTarget | null;
  setJumpTarget: (target: CuttingRoomJumpTarget | null) => void;
  health: BackendHealth;
  refreshHealth: () => Promise<void>;
  aboutOpen: boolean;
  setAboutOpen: (open: boolean) => void;
}

const EpisodeContext = createContext<EpisodeContextValue | null>(null);

const LOCAL_STORAGE_KEY = "podcastos_active_episode_id";

export function EpisodeProvider({ children }: { children: React.ReactNode }) {
  const [episodes, setEpisodes] = useState<EpisodeSession[]>([]);
  const [activeEpisode, setActiveEpisodeState] = useState<EpisodeSession | null>(null);
  const [episodeListStatus, setEpisodeListStatus] = useState<EpisodeContextValue["episodeListStatus"]>("loading");
  const [repurposeSourceText, setRepurposeSourceText] = useState<string>("");
  const [jumpTarget, setJumpTarget] = useState<CuttingRoomJumpTarget | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [health, setHealth] = useState<BackendHealth>({
    configured: false,
    reachable: false,
    execution_mode: "unavailable",
  });

  const refreshHealth = useCallback(async () => {
    const h = await fetchBackendHealth();
    setHealth(h);
  }, []);

  const refreshEpisodes = useCallback(async () => {
    try {
      const list = await apiFetch<EpisodeSession[]>("/episodes");
      setEpisodes(list);
      setActiveEpisodeState((prev) => {
        const id = prev?.id ?? window.localStorage.getItem(LOCAL_STORAGE_KEY);
        return list.find((ep) => String(ep.id) === String(id)) ?? list[0] ?? null;
      });
      setEpisodeListStatus("ready");
    } catch {
      setEpisodes([]);
      setActiveEpisodeState(null);
      setEpisodeListStatus("unavailable");
    }
  }, []);

  useEffect(() => {
    window.localStorage.removeItem("podcastos_active_episode_v2");
    window.localStorage.removeItem("podcastos_session_id");
    void Promise.resolve().then(() => Promise.all([refreshHealth(), refreshEpisodes()]));
  }, [refreshHealth, refreshEpisodes]);

  const setActiveEpisode = useCallback((ep: EpisodeSession | null) => {
    setActiveEpisodeState(ep);
    if (ep) {
      setEpisodes((list) => list.map((item) => item.id === ep.id ? ep : item));
    }
    if (typeof window !== "undefined") {
      if (ep) {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, String(ep.id));
      } else {
        window.localStorage.removeItem(LOCAL_STORAGE_KEY);
      }
    }
  }, []);

  const selectEpisodeById = useCallback(
    (id: number | string) => {
      const found = episodes.find((e) => String(e.id) === String(id));
      if (found) setActiveEpisode(found);
    },
    [episodes, setActiveEpisode]
  );

  const loadCuratedDemo = useCallback(async (): Promise<EpisodeSession> => {
    try {
      const demo = await apiFetch<EpisodeSession>("/episodes/demo", { method: "POST" });
      setEpisodes((prev) => {
        const filtered = prev.filter((e) => String(e.id) !== String(demo.id));
        return [demo, ...filtered];
      });
      setActiveEpisode(demo);
      return demo;
    } catch {
      const fallback = { ...CURATED_DEMO_EPISODE };
      setEpisodes((prev) => {
        const filtered = prev.filter((e) => String(e.id) !== String(fallback.id));
        return [fallback, ...filtered];
      });
      setActiveEpisode(fallback);
      return fallback;
    }
  }, [setActiveEpisode]);

  const createEpisodeSession = useCallback(
    async (payload: {
      title: string;
      guest_name?: string;
      source_type: "guest" | "transcript" | "youtube" | "sample";
      youtube_url?: string;
      raw_transcript?: string;
    }): Promise<EpisodeSession> => {
      try {
        const created = await apiFetch<EpisodeSession>("/episodes", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setEpisodes((prev) => [created, ...prev]);
        setActiveEpisode(created);
        return created;
      } catch (err) {
        throw err;
      }
    },
    [setActiveEpisode]
  );

  const applyEpisodeUpdate = useCallback((updated: EpisodeSession) => {
    setEpisodes((list) => list.map((item) => item.id === updated.id ? updated : item));
    setActiveEpisodeState((current) => current?.id === updated.id ? updated : current);
  }, []);

  const toggleShortlistClip = useCallback(
    async (clip: ClipCandidate) => {
      if (!activeEpisode) return;
      const current = activeEpisode.shortlisted_clips_json || [];
      const saved = !current.some((candidate) => sameClipSelection(candidate, clip));
      const updated = typeof activeEpisode.id === "number"
        ? await apiFetch<EpisodeSession>("/episodes/" + activeEpisode.id + "/shortlist", {
            method: "PUT",
            body: JSON.stringify({ clip, saved }),
          })
        : {
            ...activeEpisode,
            shortlisted_clips_json: saved
              ? [...current, clip]
              : current.filter((candidate) => !sameClipSelection(candidate, clip)),
          };
      applyEpisodeUpdate(updated);
    },
    [activeEpisode, applyEpisodeUpdate]
  );

  return (
    <EpisodeContext.Provider
      value={{
        episodes,
        activeEpisode,
        episodeListStatus,
        setActiveEpisode,
        applyEpisodeUpdate,
        selectEpisodeById,
        loadCuratedDemo,
        refreshEpisodes,
        createEpisodeSession,
        toggleShortlistClip,
        repurposeSourceText,
        setRepurposeSourceText,
        jumpTarget,
        setJumpTarget,
        health,
        refreshHealth,
        aboutOpen,
        setAboutOpen,
      }}
    >
      {children}
    </EpisodeContext.Provider>
  );
}

export function useEpisode() {
  const ctx = useContext(EpisodeContext);
  if (!ctx) {
    throw new Error("useEpisode must be used inside EpisodeProvider");
  }
  return ctx;
}
