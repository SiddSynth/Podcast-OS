import { NextRequest, NextResponse } from "next/server";
import demo from "./sample.generated.json";
import { SAMPLE_PROMPTS } from "./samplePrompts";
import { demoHealth } from "../serverMode";

function unavailable() {
  return NextResponse.json(
    { detail: "The public demo uses fictional examples. Open the private installation to work with your own data." },
    { status: 403 },
  );
}

export async function handleVercelBackend(request: NextRequest, path: string) {
  const { method } = request;
  if (method === "GET") {
    if (path === "health") return NextResponse.json(demoHealth);
    if (path === "settings") return NextResponse.json({ runtime: "public-demo", execution_mode: "demo-only" });
    if (["episodes/demo", "episodes/" + demo.episode.id].includes(path)) return NextResponse.json(demo.episode);
    if (path === "episodes") return NextResponse.json([demo.episode]);
    if (path === "guests/reports" || path === "kb") return NextResponse.json([]);
    if (path === "prompts") {
      const category = request.nextUrl.searchParams.get("category");
      const favorites = request.nextUrl.searchParams.get("favorite_only") === "true";
      return NextResponse.json(SAMPLE_PROMPTS.filter((row) =>
        (!category || row.category === category) && (!favorites || row.is_favorite)));
    }
    if (path === "kb/formats") return NextResponse.json({ supported_extensions: [], max_file_size_mb: 0 });
    if (path === "analytics") return NextResponse.json({
      total_episodes: null, measured_runs: null, avg_latency_ms: null,
      token_usage: null, token_usage_measured: false, estimated_api_cost: null,
      mode_breakdown: {}, unavailable: true,
    });
    return unavailable();
  }
  if (method !== "POST") return unavailable();
  if (path === "episodes/demo") return NextResponse.json(demo.episode);
  if (!["guests/research", "content/repurpose", "sponsors/outreach", "shorts/find", "podcastgpt/chat"].includes(path)) {
    return unavailable();
  }
  // Demo request bodies contain only mode flags, sample IDs, or a short sample search.
  const reader = request.body?.getReader();
  if (!reader) return unavailable();
  const decoder = new TextDecoder();
  let raw = "", size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return unavailable();
      }
      raw += decoder.decode(value, { stream: true });
    }
    const body = JSON.parse(raw + decoder.decode());
    if (body?.use_demo !== true) return unavailable();
    if (path === "guests/research") {
      return NextResponse.json({ execution_mode: "demo", analysis_raw: demo.dossier });
    }
    if (path === "sponsors/outreach") return NextResponse.json(demo.partnership);
    if (path === "content/repurpose") {
      const clipId = body.sample_clip_id ?? demo.episode.clips_json[0].id;
      return Object.hasOwn(demo.drafts, clipId)
        ? NextResponse.json(demo.drafts[clipId as keyof typeof demo.drafts]) : unavailable();
    }
    if (path === "shorts/find") {
      return NextResponse.json({
        execution_mode: "demo", transcript_available: true, has_timestamps: true,
        episode_title: demo.episode.title, clips: demo.episode.clips_json, segments: demo.episode.segments_json,
      });
    }
    if (typeof body.query === "string" && body.query.length <= 300) {
      const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
      const terms = new Set(words(body.query).filter((term) => term.length >= 3));
      const matches = demo.episode.segments_json.flatMap((cue) => {
        const tokens = new Set(words(cue.text));
        const matched = [...terms].filter((term) => tokens.has(term)).length;
        return matched && matched >= Math.ceil(terms.size / 2) ? [{
          quote: cue.text, speaker: cue.speaker, timestamp: cue.timestamp, start_sec: cue.start_sec,
          episode: demo.episode.title, episode_id: demo.episode.id, cue_id: cue.cue_id,
          similarity_score: matched / terms.size,
        }] : [];
      }).sort((a, b) => b.similarity_score - a.similarity_score);
      return NextResponse.json({
        ...matches[0], execution_mode: "demo", insufficient_evidence: !matches.length,
        related_chunks: matches.slice(0, 5),
        answer: matches.length ? "Closest passage in the fictional sample." : "No matching passage in the fictional sample.",
      });
    }
    return unavailable();
  } catch {
    return NextResponse.json({ detail: "Invalid sample request." }, { status: 400 });
  }
}
