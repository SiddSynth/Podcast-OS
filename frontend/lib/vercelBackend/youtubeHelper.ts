import { TranscriptSegment } from "../curatedDemo";
import { formatTimestamp } from "./transcriptParser";

export function extractVideoId(urlOrText: string): string | null {
  if (!urlOrText) return null;
  const m = urlOrText.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([0-9A-Za-z_-]{11})/);
  return m ? m[1] : null;
}

export async function getYoutubeMetadata(videoId: string): Promise<{ title: string; author: string }> {
  try {
    const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const res = await fetch(url, { headers: { "User-Agent": "PodcastOS/2.1" } });
    if (!res.ok) return { title: "", author: "" };
    const data = (await res.json()) as any;
    return { title: data.title || "", author: data.author_name || "" };
  } catch {
    return { title: "", author: "" };
  }
}

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchYoutubeTranscriptSegments(videoId: string): Promise<{
  segments: TranscriptSegment[];
  error: string | null;
}> {
  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!watchRes.ok) {
      return { segments: [], error: `YouTube page returned HTTP ${watchRes.status}.` };
    }
    const html = await watchRes.text();
    const match = html.match(/"captionTracks":(\[.*?\])/);
    if (!match) {
      return { segments: [], error: "No public caption tracks were exposed for this YouTube video." };
    }

    const tracks = JSON.parse(match[1]) as Array<{ baseUrl: string; languageCode?: string }>;
    if (!Array.isArray(tracks) || tracks.length === 0) {
      return { segments: [], error: "No caption tracks found." };
    }

    const preferred =
      tracks.find((t) => (t.languageCode || "").startsWith("en")) || tracks[0];
    if (!preferred?.baseUrl) {
      return { segments: [], error: "Caption track URL missing." };
    }

    const capRes = await fetch(preferred.baseUrl);
    if (!capRes.ok) {
      return { segments: [], error: `Failed to fetch caption track (HTTP ${capRes.status}).` };
    }
    const xml = await capRes.text();
    const segments: TranscriptSegment[] = [];
    const textTagRe = /<text start="([^"]+)"(?: dur="([^"]+)")?[^>]*>([\s\S]*?)<\/text>/g;
    let m: RegExpExecArray | null;
    while ((m = textTagRe.exec(xml)) !== null) {
      const start = parseFloat(m[1]);
      const dur = m[2] ? parseFloat(m[2]) : 3.0;
      const clean = decodeHtmlEntities(m[3].replace(/<[^>]+>/g, " "));
      if (!clean || Number.isNaN(start)) continue;
      const end = Math.round((start + Math.max(0.5, dur)) * 100) / 100;
      segments.push({
        index: segments.length,
        speaker: null,
        text: clean,
        start_sec: Math.round(start * 100) / 100,
        end_sec: end,
        timestamp: formatTimestamp(start),
        timestamp_end: formatTimestamp(end),
      });
    }
    if (segments.length === 0) {
      return { segments: [], error: "Caption track returned zero readable segments." };
    }
    return { segments, error: null };
  } catch (err) {
    return {
      segments: [],
      error: `YouTube transcript unavailable: ${err instanceof Error ? err.message : "unknown error"}`,
    };
  }
}
