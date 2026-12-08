import dns from "node:dns/promises";
import net from "node:net";

function isForbiddenIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;
  if (ip === "::1" || ip === "::" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) {
    return true;
  }
  const parts = ip.split(".").map(Number);
  if (parts.length === 4 && parts.every((n) => !Number.isNaN(n))) {
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
  }
  return false;
}

export async function validatePublicUrl(rawUrl: string): Promise<string> {
  const cleaned = (rawUrl || "").trim();
  if (!cleaned.startsWith("http://") && !cleaned.startsWith("https://")) {
    throw new Error("Only http:// and https:// URLs are permitted.");
  }
  const parsed = new URL(cleaned);
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host === "0.0.0.0" || host === "metadata.google.internal" || host.endsWith(".local")) {
    throw new Error("Access to internal or local hostnames is blocked.");
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error(`Could not resolve hostname '${host}'.`);
  }
  for (const rec of records) {
    if (isForbiddenIp(rec.address)) {
      throw new Error("Requests to private, loopback, or reserved network addresses are blocked.");
    }
  }
  return cleaned;
}

export function sanitizeUntrustedText(text: string, maxChars = 12000): string {
  return (text || "").replace(/\0/g, "").trim().slice(0, maxChars);
}

export async function safeScrapeWebsite(rawUrl: string): Promise<{
  ok: boolean;
  url: string;
  title: string;
  text: string;
  error: string | null;
}> {
  let safeUrl = rawUrl;
  try {
    safeUrl = await validatePublicUrl(rawUrl);
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      title: "",
      text: "",
      error: err instanceof Error ? err.message : "Invalid URL",
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(safeUrl, {
      headers: { "User-Agent": "PodcastOS/2.1 (+https://github.com/SiddSynth/Podcast-OS)" },
      redirect: "manual",
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { ok: false, url: safeUrl, title: "", text: "", error: `HTTP ${res.status}` };
    }

    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    if (!ctype.includes("text/html") && !ctype.includes("text/plain")) {
      return { ok: false, url: safeUrl, title: "", text: "", error: `Unsupported content-type: ${ctype}` };
    }

    const html = (await res.text()).slice(0, 600_000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";

    const stripped = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();

    return {
      ok: true,
      url: safeUrl,
      title: pageTitle,
      text: sanitizeUntrustedText(stripped, 12000),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      url: safeUrl,
      title: "",
      text: "",
      error: err instanceof Error ? err.message : "Fetch error",
    };
  }
}
