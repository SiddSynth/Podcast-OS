import type { Metadata } from "next";
import "./globals.css";
import { EpisodeProvider } from "@/lib/episodeContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "PodcastOS — The Cutting Room",
  description: "Good conversations deserve a second life. Episode-centric research, transcript cutting room, and multi-format repurposing studio.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#fbf8f2] text-[#251f1a] antialiased">
        <EpisodeProvider>
          <AppShell>{children}</AppShell>
        </EpisodeProvider>
      </body>
    </html>
  );
}
