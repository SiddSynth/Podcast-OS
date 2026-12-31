"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  FileSearch,
  Scissors,
  Repeat2,
  Handshake,
  BookOpen,
  Sparkles,
  BarChart3,
  Settings,
  Info,
  Menu,
  X,
  Play,
  Command,
} from "lucide-react";
import { useEpisode } from "@/lib/episodeContext";
import { ModeBadge } from "./ModeBadge";

const primaryNav = [
  { name: "Studio", href: "/", aliases: ["/"], icon: Home },
  { name: "Prepare", href: "/prepare", aliases: ["/prepare", "/research"], icon: FileSearch },
  { name: "Cutting Room", href: "/cutting-room", aliases: ["/cutting-room", "/shorts", "/rajgpt"], icon: Scissors },
  { name: "Repurpose", href: "/repurpose", aliases: ["/repurpose", "/content"], icon: Repeat2 },
  { name: "Partnerships", href: "/partnerships", aliases: ["/partnerships", "/sponsors"], icon: Handshake },
];

const secondaryNav = [
  { name: "Knowledge Base", href: "/kb", icon: BookOpen },
  { name: "Prompt Library", href: "/prompts", icon: Sparkles },
  { name: "Analytics", href: "/analytics", icon: BarChart3 },
  { name: "Settings", href: "/settings", icon: Settings },
];

export function PodcastOSWordmark() {
  return (
    <Link href="/" className="flex items-center gap-2.5 group">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="PodcastOS Cutting Room mark"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="7" fill="#251f1a" />
        {/* Transcript bars */}
        <rect x="6" y="10" width="8" height="3" rx="1.5" fill="#fbf8f2" />
        <rect x="6" y="15" width="11" height="3" rx="1.5" fill="#dfb297" />
        <rect x="6" y="20" width="7" height="3" rx="1.5" fill="#fbf8f2" />
        {/* Playhead / splice cut line */}
        <rect x="19.5" y="5.5" width="2.5" height="21" rx="1.25" fill="#d9774a" />
        <circle cx="20.75" cy="7.5" r="2.25" fill="#d9774a" />
        {/* Clip marker */}
        <rect x="24" y="12" width="3" height="8" rx="1.5" fill="#f5e4d7" />
      </svg>
      <div className="leading-tight">
        <div className="font-heading text-base font-bold text-[#232326] tracking-tight flex items-center gap-1">
          <span>PodcastOS</span>
        </div>
        <div className="text-[11px] text-[#686872] font-medium tracking-tight">
          The Cutting Room
        </div>
      </div>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const editorRoute = ["/cutting-room", "/shorts", "/rajgpt"].includes(pathname);
  const router = useRouter();
  const { episodes, activeEpisode, selectEpisodeById, loadCuratedDemo, health, aboutOpen, setAboutOpen } = useEpisode();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const drawerRef = useRef<HTMLDialogElement>(null);
  const aboutDialogRef = useRef<HTMLDialogElement>(null);
  const cmdDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => { if (desktop.matches) drawer.close(); };
    if (mobileOpen && !drawer.open && !desktop.matches) drawer.showModal();
    if (!mobileOpen && drawer.open) drawer.close();
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [mobileOpen]);

  useEffect(() => {
    const dialog = aboutDialogRef.current;
    if (!dialog) return;
    if (aboutOpen && !dialog.open) dialog.showModal();
    if (!aboutOpen && dialog.open) dialog.close();
  }, [aboutOpen]);

  useEffect(() => {
    const dialog = cmdDialogRef.current;
    if (!dialog) return;
    if (commandOpen && !dialog.open) dialog.showModal();
    if (!commandOpen && dialog.open) dialog.close();
  }, [commandOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const allRoutes = [
    ...primaryNav.map((n) => ({ name: n.name, href: n.href })),
    ...secondaryNav.map((n) => ({ name: n.name, href: n.href })),
  ];
  const filteredRoutes = allRoutes.filter((r) => r.name.toLowerCase().includes(cmdQuery.trim().toLowerCase()));

  const isRouteActive = (href: string, aliases?: string[]) => {
    if (aliases) return aliases.includes(pathname);
    return pathname === href;
  };

  const statusBadgeMode = health.runtime === "public-demo" ? "demo" : health.reachable ? "deterministic" : "unavailable";
  const statusLabel = health.runtime === "public-demo" ? "Fictional Demo" : health.reachable ? "Local Engine" : "Backend Offline";

  const SidebarContent = (
    <div className="flex flex-col h-full justify-between bg-[#f0eae1] border-r border-[#d8cec2]">
      <div>
        <div className="px-5 h-16 flex items-center justify-between border-b border-[#d8cec2]">
          <PodcastOSWordmark />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="md:hidden p-1.5 rounded-md text-[#625950] hover:text-[#251f1a] hover:bg-[#fbf8f2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Primary workspace" className="px-3 py-4 space-y-1">
          <div className="px-3 pb-1.5 text-xs font-medium text-[#625950]">Workspace</div>
          {primaryNav.map((item) => {
            const active = isRouteActive(item.href, item.aliases);
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
                  active
                    ? "bg-[#f5e4d7] text-[#251f1a] font-semibold border-l-2 border-[#984624]"
                    : "text-[#625950] hover:text-[#251f1a] hover:bg-[#fbf8f2]/70"
                }`}
              >
                <item.icon className={`w-4 h-4 shrink-0 ${active ? "text-[#984624]" : "text-[#625950]"}`} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        <nav aria-label="Studio tools" className="px-3 py-2 space-y-1 border-t border-[#d8cec2] mx-3 pt-4">
          <div className="px-2 pb-1.5 text-xs font-medium text-[#625950]">Tools &amp; System</div>
          {secondaryNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.name}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                  active
                    ? "bg-[#f5e4d7] text-[#251f1a] font-semibold border-l-2 border-[#984624]"
                    : "text-[#625950] hover:text-[#251f1a] hover:bg-[#fbf8f2]/70"
                }`}
              >
                <item.icon className={`w-4 h-4 shrink-0 ${active ? "text-[#984624]" : "text-[#625950]"}`} />
                <span>{item.name}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setAboutOpen(true);
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-sm text-[#625950] hover:text-[#251f1a] hover:bg-[#fbf8f2]/70 transition-colors text-left"
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>About &amp; Limits</span>
          </button>
        </nav>
      </div>

      <div className="p-4 border-t border-[#d8cec2] space-y-2.5 bg-[#f7f1e8]">
        <div className="flex items-center justify-between gap-2">
          <ModeBadge mode={statusBadgeMode} label={statusLabel} />
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Open quick navigation"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#d8cec2] bg-[#fbf8f2] text-xs font-mono text-[#625950] hover:text-[#251f1a]"
            title="Open quick jump menu"
          >
            <Command className="w-3 h-3" />
            <span>K</span>
          </button>
        </div>
        <p className="text-xs text-[#625950] leading-snug">
          Good conversations deserve a second life.
        </p>
        <p className="text-[11px] text-[#625950]">
          Made for curious creators, by SiddSynth.
        </p>
      </div>
    </div>
  );

  return (
    <div className={`flex h-screen overflow-hidden bg-[#fbf8f2] editorial-shell ${editorRoute ? "editor-route-shell" : ""}`}>
      {/* Desktop Sidebar */}
      <a href="#workspace-main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:p-3">
        Skip to workspace
      </a>
      <aside className="workspace-sidebar hidden md:block w-60 shrink-0 h-full overflow-y-auto">{SidebarContent}</aside>

      <dialog ref={drawerRef} id="workspace-navigation" aria-label="Workspace navigation"
        onClose={() => setMobileOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-64 max-w-[calc(100%-2rem)] overflow-y-auto bg-white p-0 shadow-xl">
        {SidebarContent}
      </dialog>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Workspace Bar */}
        <header className="workspace-topbar h-16 bg-[#FFFFFF] border-b border-[#E2E2E8] px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-controls="workspace-navigation"
              aria-expanded={mobileOpen}
              className="md:hidden p-2 rounded-lg border border-[#E2E2E8] text-[#232326]"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 min-w-0 flex-1">
              <label htmlFor="active-episode-select" className="text-xs font-medium text-[#686872] hidden sm:inline shrink-0">
                Session:
              </label>
              {episodes.length > 0 ? (
                <select
                  id="active-episode-select"
                  aria-label="Active episode"
                  value={activeEpisode ? String(activeEpisode.id) : ""}
                  onChange={(e) => selectEpisodeById(e.target.value)}
                  className="w-full max-w-[175px] sm:max-w-[300px] truncate rounded-lg border border-[#E2E2E8] bg-[#F4F4F6] px-2.5 py-1.5 text-xs font-medium text-[#232326]"
                >
                  {episodes.map((ep) => (
                    <option key={String(ep.id)} value={String(ep.id)}>
                      {ep.is_sample ? "[Demo] " : ""}
                      {ep.title}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-[#686872] truncate">No active episode selected</span>
              )}
              {activeEpisode?.is_sample && (
                <span className="hidden md:inline-flex">
                  <ModeBadge mode="demo" label="Sample Episode" />
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await loadCuratedDemo();
                router.push("/cutting-room");
              }}
              className="btn-surface px-2.5 sm:px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 text-[#B8205A]" />
              <span className="hidden sm:inline">One-Click Demo</span>
              <span className="sm:hidden">Demo</span>
            </button>
            <Link
              href="/cutting-room"
              className="hidden sm:inline-flex btn-pink px-3.5 py-1.5 rounded-lg text-xs items-center gap-1.5"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cutting Room</span>
            </Link>
          </div>
        </header>

        <main id="workspace-main" tabIndex={-1} className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className={editorRoute ? "editorial-container" : "max-w-7xl mx-auto"}>{children}</div>
        </main>
      </div>

      {/* Native About Dialog */}
      <dialog
        ref={aboutDialogRef}
        onClose={() => setAboutOpen(false)}
        aria-labelledby="about-dialog-title"
        className="m-auto w-full max-w-xl rounded-2xl bg-[#FFFFFF] text-[#232326] border border-[#E2E2E8] p-0 shadow-2xl"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-[#E2E2E8] pb-3">
            <div>
              <h2 id="about-dialog-title" className="font-heading text-lg font-bold text-[#232326]">
                About PodcastOS — The Cutting Room
              </h2>
              <p className="text-xs text-[#686872] mt-0.5">How the system works, what is deterministic, and known limits.</p>
            </div>
            <button
              type="button"
              onClick={() => setAboutOpen(false)}
              className="px-2.5 py-1 rounded-lg border border-[#E2E2E8] text-xs text-[#686872] hover:text-[#232326]"
            >
              Close
            </button>
          </div>

          <div className="space-y-3 text-sm text-[#232326] leading-relaxed">
            <div>
              <h3 className="font-semibold text-sm">1. Execution Modes</h3>
              <p className="text-xs text-[#686872] mt-1">
                Every workflow reports its mode explicitly: <strong>Live AI Analysis</strong> (Gemini via server-side API key),{" "}
                <strong>Local Deterministic</strong> (local parsers, lexical passage search, and heuristic scoring), or{" "}
                <strong>Curated Demo</strong> (fictional demonstration episodes). Failures are surfaced rather than hidden behind fake output.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-sm">2. Transcript Parsing &amp; Heuristic Scoring</h3>
              <p className="text-xs text-[#686872] mt-1">
                SRT, VTT and available YouTube captions preserve exact cue boundaries. Inline <code>[MM:SS]</code> markers preserve the start time. An inferred end is marked as estimated.
                Untimed text stays untimed. The clip score reflects editorial heuristics.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-sm">3. Retrieval &amp; Technical Limitations</h3>
              <p className="text-xs text-[#686872] mt-1">
                Conversation search matches words in source passages. Video rendering/export is not performed in-browser—the Cutting Room exports verified cut points, edit notes, and SRT subtitles for your editor.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E2E2E8] flex items-center justify-between text-xs text-[#686872]">
            <span>Made for curious creators, by SiddSynth.</span>
            <Link href="/settings" onClick={() => setAboutOpen(false)} className="text-[#B8205A] font-medium hover:underline">
              Check System Health →
            </Link>
          </div>
        </div>
      </dialog>

      {/* Native Command Palette Dialog */}
      <dialog
        ref={cmdDialogRef}
        onClose={() => {
          setCommandOpen(false);
          setCmdQuery("");
        }}
        aria-label="Quick navigation"
        className="m-auto mt-20 w-full max-w-md rounded-2xl bg-[#FFFFFF] text-[#232326] border border-[#E2E2E8] p-0 shadow-2xl"
      >
        <div className="p-3 border-b border-[#E2E2E8] flex items-center gap-2">
          <input
            type="text"
            autoFocus
            value={cmdQuery}
            onChange={(e) => setCmdQuery(e.target.value)}
            placeholder="Jump to workspace section..."
            aria-label="Find a workspace section"
            onKeyDown={(event) => {
              if (event.key === "Enter" && filteredRoutes[0]) {
                router.push(filteredRoutes[0].href);
                setCommandOpen(false);
              }
            }}
            className="w-full text-sm px-2 py-1 bg-transparent"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            className="text-xs font-mono px-2 py-1 rounded border border-[#E2E2E8] text-[#686872]"
          >
            ESC
          </button>
        </div>
        <div className="p-2 max-h-72 overflow-y-auto space-y-1">
          {filteredRoutes.length === 0 && <p role="status" className="p-2 text-sm">No workspace sections match.</p>}
          {filteredRoutes.map((r) => (
            <button
              key={r.href}
              type="button"
              onClick={() => {
                router.push(r.href);
                setCommandOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-left hover:bg-[#F4F4F6]"
            >
              <span className="font-medium text-[#232326]">{r.name}</span>
              <span className="text-xs font-mono text-[#686872]">{r.href}</span>
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}
