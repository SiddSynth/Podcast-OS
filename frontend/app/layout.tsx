import type { Metadata } from "next";
import { Bricolage_Grotesque, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { EpisodeProvider } from "@/lib/episodeContext";
import { AppShell } from "@/components/AppShell";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-bricolage",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "PodcastOS — The Cutting Room",
  description: "Good conversations deserve a second life. Episode-centric research, transcript cutting room, and multi-format repurposing studio.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-[#F4F4F6] text-[#232326] antialiased">
        <EpisodeProvider>
          <AppShell>{children}</AppShell>
        </EpisodeProvider>
      </body>
    </html>
  );
}
