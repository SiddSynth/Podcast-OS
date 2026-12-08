"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { apiFetch, fetchBackendHealth, BackendHealth } from "./api";
import { CURATED_DEMO_EPISODE, EpisodeSession, ClipCandidate } from "./curatedDemo";

interface CuttingRoomJumpTarget {
  episodeTitle?: string;
  timestampSec?: number | null;
  quote?: string;
}

interface EpisodeContextValue {
  episodes: EpisodeSession[];
  activeEpisode: EpisodeSession | null;
  setActiveEpisode: (ep: EpisodeSession | null) => void;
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

const LOCAL_STORAGE_KEY = "podcastos_active_episode_v2";

export function EpisodeProvider({ children }: { children: React.ReactNode }) {
  const [episodes, setEpisodes] = useState<EpisodeSession[]>([]);
  const [activeEpisode, setActiveEpisodeState] = useState<EpisodeSession | null>(null);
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
        if (prev) {
          const updated = list.find((e) => String(e.id) === String(prev.id));
          return updated || prev;
        }
        return list.length > 0 ? list[0] : null;
      });
    } catch {
      // Backend unreachable; restore localStorage session if present
      if (typeof window !== "undefined") {
        const saved = window.localStorage.getItem(LOCAL_STORAGE_KEY);
        if (saved) {
          try {
            const parsed = JSON.parse(saved) as EpisodeSession;
            setEpisodes((prev) => (prev.length > 0 ? prev : [parsed]));
            setActiveEpisodeState((prev) => prev || parsed);
          } catch {
            // ignore
          }
        }
      }
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    refreshEpisodes();
  }, [refreshHealth, refreshEpisodes]);

  const setActiveEpisode = useCallback((ep: EpisodeSession | null) => {
    setActiveEpisodeState(ep);
    if (typeof window !== "undefined") {
      if (ep) {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(ep));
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

  const toggleShortlistClip = useCallback(
    async (clip: ClipCandidate) => {
      if (!activeEpisode) return;
      const current = activeEpisode.shortlisted_clips_json || [];
      const exists = current.some((c) => c.id === clip.id && c.original_excerpt === clip.original_excerpt);
      const nextList = exists
        ? current.filter((c) => !(c.id === clip.id && c.original_excerpt === clip.original_excerpt))
        : [...current, clip];

      const updatedLocal: EpisodeSession = {
        ...activeEpisode,
        shortlisted_clips_json: nextList,
      };
      setActiveEpisode(updatedLocal);
      setEpisodes((prev) => prev.map((e) => (String(e.id) === String(updatedLocal.id) ? updatedLocal : e)));

      if (typeof activeEpisode.id === "number") {
        try {
          await apiFetch(`/episodes/${activeEpisode.id}`, {
            method: "PATCH",
            body: JSON.stringify({ shortlisted_clips_json: nextList }),
          });
        } catch {
          // persisted in local state/storage
        }
      }
    },
    [activeEpisode, setActiveEpisode]
  );

  return (
    <EpisodeContext.Provider
      value={{
        episodes,
        activeEpisode,
        setActiveEpisode,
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
