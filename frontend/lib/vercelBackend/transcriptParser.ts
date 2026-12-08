import { ClipCandidate, TranscriptSegment, EditorialCriterion } from "../curatedDemo";

export function formatTimestamp(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || seconds < 0 || Number.isNaN(seconds)) return null;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function parseTimestampToSeconds(ts: string): number | null {
  if (!ts) return null;
  const parts = ts.trim().replace(",", ".").split(":");
  if (parts.length === 3) {
    const [h, m, s] = parts.map(Number);
    if ([h, m, s].some(Number.isNaN)) return null;
    return Math.round((h * 3600 + m * 60 + s) * 100) / 100;
  }
  if (parts.length === 2) {
    const [m, s] = parts.map(Number);
    if ([m, s].some(Number.isNaN)) return null;
    return Math.round((m * 60 + s) * 100) / 100;
  }
  return null;
}

function extractSpeakerAndText(body: string): { speaker: string | null; text: string } {
  const m = body.trim().match(/^([A-Z][A-Za-z0-9 ._-]{1,36}):\s+(.+)$/);
  if (m) return { speaker: m[1].trim(), text: m[2].trim() };
  return { speaker: null, text: body.trim() };
}

export function parseTranscript(rawText: string): {
  has_timestamps: boolean;
  duration_sec: number | null;
  segments: TranscriptSegment[];
} {
  const text = (rawText || "").trim();
  if (!text) return { has_timestamps: false, duration_sec: null, segments: [] };

  const lines = text.split(/\r?\n/);
  const cueRe = /(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}|\d{1,2}:\d{2}[.,]\d{1,3})/;

  if (lines.some((l) => cueRe.test(l))) {
    const segments: TranscriptSegment[] = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      const m = line.match(cueRe);
      if (m) {
        const startSec = parseTimestampToSeconds(m[1]);
        const endSec = parseTimestampToSeconds(m[2]);
        i += 1;
        const cueLines: string[] = [];
        while (i < lines.length && lines[i].trim() && !cueRe.test(lines[i])) {
          if (!/^\d+$/.test(lines[i].trim())) {
            cueLines.push(lines[i].trim().replace(/<[^>]+>/g, ""));
          }
          i += 1;
        }
        const joined = cueLines.join(" ").trim();
        if (joined) {
          const { speaker, text: spoken } = extractSpeakerAndText(joined);
          segments.push({
            index: segments.length,
            speaker,
            text: spoken,
            start_sec: startSec,
            end_sec: endSec,
            timestamp: formatTimestamp(startSec),
            timestamp_end: formatTimestamp(endSec),
          });
        }
      } else {
        i += 1;
      }
    }
    if (segments.length > 0) {
      const lastEnd = Math.max(...segments.map((s) => Number(s.end_sec || s.start_sec || 0)));
      return {
        has_timestamps: true,
        duration_sec: lastEnd > 0 ? Math.round(lastEnd * 100) / 100 : null,
        segments,
      };
    }
  }

  const inlineRe = /^\s*(?:\[(\d{1,2}:\d{2}(?::\d{2})?)\]|\((\d{1,2}:\d{2}(?::\d{2})?)\)|(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–|]?)\s*(.+)$/;
  const timedRows: TranscriptSegment[] = [];
  for (const line of lines) {
    const stripped = line.trim();
    if (!stripped) continue;
    const m = stripped.match(inlineRe);
    if (m) {
      const tsStr = m[1] || m[2] || m[3];
      const body = m[4];
      const sec = parseTimestampToSeconds(tsStr);
      if (sec !== null) {
        const { speaker, text: spoken } = extractSpeakerAndText(body);
        timedRows.push({
          index: timedRows.length,
          speaker,
          text: spoken,
          start_sec: sec,
          end_sec: null,
          timestamp: formatTimestamp(sec),
          timestamp_end: null,
        });
      }
    } else if (timedRows.length > 0) {
      timedRows[timedRows.length - 1].text = `${timedRows[timedRows.length - 1].text} ${stripped}`.trim();
    }
  }

  if (timedRows.length >= 2) {
    for (let idx = 0; idx < timedRows.length - 1; idx++) {
      const nextStart = timedRows[idx + 1].start_sec ?? null;
      timedRows[idx].end_sec = nextStart;
      timedRows[idx].timestamp_end = formatTimestamp(nextStart);
    }
    const last = timedRows[timedRows.length - 1];
    const tail = Math.round(((last.start_sec || 0) + Math.max(8, last.text.split(/\s+/).length / 2.5)) * 100) / 100;
    last.end_sec = tail;
    last.timestamp_end = formatTimestamp(tail);
    return { has_timestamps: true, duration_sec: tail, segments: timedRows };
  }

  const passages: TranscriptSegment[] = [];
  for (const line of lines) {
    const stripped = line.trim();
    if (!stripped) continue;
    const { speaker, text: spoken } = extractSpeakerAndText(stripped);
    passages.push({
      index: passages.length,
      speaker,
      text: spoken,
      start_sec: null,
      end_sec: null,
      timestamp: null,
      timestamp_end: null,
    });
  }
  return { has_timestamps: false, duration_sec: null, segments: passages };
}

function formatSrtTime(seconds: number): string {
  const ms = Math.round((seconds - Math.floor(seconds)) * 1000);
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function buildSrtFromSegments(
  segments: TranscriptSegment[],
  startSec?: number | null,
  endSec?: number | null
): string | null {
  const timed = segments.filter((s) => s.start_sec !== null && s.start_sec !== undefined);
  if (timed.length === 0) return null;
  const offset = Number(startSec || 0);
  const filtered: Array<[number, number, string]> = [];
  for (const s of timed) {
    const st = Number(s.start_sec);
    const en = Number(s.end_sec || st + 4);
    if (startSec !== null && startSec !== undefined && en < startSec) continue;
    if (endSec !== null && endSec !== undefined && st > endSec) continue;
    const relStart = Math.max(0, st - offset);
    const relEnd = Math.max(relStart + 0.5, en - offset);
    filtered.push([relStart, relEnd, s.text]);
  }
  if (filtered.length === 0) return null;
  return filtered
    .map(([st, en, txt], idx) => `${idx + 1}\n${formatSrtTime(st)} --> ${formatSrtTime(en)}\n${txt}`)
    .join("\n\n");
}

export function evaluateEditorialHeuristics(
  text: string,
  hasTimestamps: boolean,
  durationSec: number | null
) {
  const low = (text || "").toLowerCase();
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const firstSentence = text.trim().split(/[.!?\n]+/)[0] || "";
  const firstWords = firstSentence.trim().split(/\s+/).length;

  const strongOpening =
    firstWords >= 8 &&
    firstWords <= 28 &&
    (/\b(never|most|why|every|beat|stop|actually|problem|secret|truth|instead)\b|\?/.test(firstSentence.toLowerCase()) ||
      firstSentence.length >= 45);
  const standaloneClarity =
    wordCount >= 35 && wordCount <= 185 && !/^(and |but |so |then |also |it |that )/i.test(low.trim());
  const emotionalIntensity = /\b(quit|fail|regret|mask|trap|courage|survive|trick|wait|actually|never|beat|worry|panic)\b/.test(low);
  const novelty = /\b\d+%|\$\d+|\b(ninety|four-hundred|eighteen|ten times|first|contrary|instead)\b/.test(low);
  const discussionPotential = /\b(instead|versus|vs|rather than|better than|don't|beats|myth|political|habit)\b/.test(low);
  const contextRequired = wordCount < 30 || /^(this|that|they|those|it)\b/i.test(low.trim());

  const tags: string[] = [];
  let score = 45;
  const criteria: EditorialCriterion[] = [];
  const checks: Array<[string, boolean, number, string]> = [
    ["Strong opening", strongOpening, 15, "First sentence is concise and frames a direct tension or claim."],
    ["Standalone clarity", standaloneClarity, 15, "Passage length (35–185 words) works without prior setup."],
    ["Emotional intensity", emotionalIntensity, 10, "Contains candid, high-conviction, or self-correcting phrasing."],
    ["Novelty", novelty, 10, "Includes concrete contrast, specific figures, or counter-intuitive framing."],
    ["Discussion potential", discussionPotential, 10, "Presents a debatable trade-off or clear point of view."],
  ];
  for (const [label, met, weight, reason] of checks) {
    if (met) {
      tags.push(label);
      score += weight;
    }
    criteria.push({ label, met, weight, reason });
  }
  if (contextRequired) {
    tags.push("Context required");
    score = Math.max(30, score - 10);
    criteria.push({
      label: "Context required",
      met: true,
      weight: -10,
      reason: "Starts with a pronoun or short fragment; consider adding brief host setup.",
    });
  }

  return {
    heuristic_score: Math.min(98, Math.max(25, score)),
    editorial_tags: tags,
    criteria_breakdown: criteria,
    scoring_note:
      "Heuristic editorial score (0–100) derived from opening length, standalone word count, specificity, and contrast markers. It is not a prediction of views or audience retention.",
    timing_verified: hasTimestamps,
    duration_sec: durationSec !== null ? Math.round(durationSec * 10) / 10 : null,
  };
}

export function extractDeterministicClips(
  segments: TranscriptSegment[],
  fullTranscript: string,
  hasTimestamps: boolean,
  title: string,
  speakerFallback = "Speaker"
): ClipCandidate[] {
  if (segments.length === 0) return [];

  const windows: Array<{ sIdx: number; eIdx: number; bucket: TranscriptSegment[] }> = [];
  if (hasTimestamps && segments.length > 6 && segments.slice(0, 6).every((s) => s.text.split(/\s+/).length < 22)) {
    let i = 0;
    while (i < segments.length) {
      const bucket = [segments[i]];
      let words = segments[i].text.split(/\s+/).length;
      let j = i + 1;
      while (j < segments.length && words < 75) {
        bucket.push(segments[j]);
        words += segments[j].text.split(/\s+/).length;
        j += 1;
      }
      windows.push({ sIdx: i, eIdx: j - 1, bucket });
      i = Math.max(i + 2, j - 1);
    }
  } else {
    for (let idx = 0; idx < segments.length; idx++) {
      const seg = segments[idx];
      if ((seg.speaker || "").toLowerCase() === "host" && seg.text.split(/\s+/).length < 35 && idx + 1 < segments.length) {
        windows.push({ sIdx: idx, eIdx: idx + 1, bucket: [seg, segments[idx + 1]] });
      } else if ((seg.speaker || "").toLowerCase() !== "host" || seg.text.split(/\s+/).length >= 25) {
        windows.push({ sIdx: idx, eIdx: idx, bucket: [seg] });
      }
    }
  }

  if (windows.length === 0) {
    windows.push({ sIdx: 0, eIdx: segments.length - 1, bucket: segments });
  }

  const scored = windows
    .map((w) => {
      const rawExcerpt = w.bucket.map((s) => (s.speaker ? `${s.speaker}: ${s.text}` : s.text)).join(" ").trim();
      const startSec = hasTimestamps ? w.bucket[0].start_sec ?? null : null;
      let endSec = hasTimestamps ? w.bucket[w.bucket.length - 1].end_sec ?? null : null;
      if (hasTimestamps && startSec !== null && endSec === null) {
        endSec = Math.round((startSec + Math.max(15, rawExcerpt.split(/\s+/).length / 2.5)) * 100) / 100;
      }
      const durSec =
        hasTimestamps && startSec !== null && endSec !== null ? Math.round((endSec - startSec) * 10) / 10 : null;
      const heuristics = evaluateEditorialHeuristics(rawExcerpt, hasTimestamps, durSec);
      return { ...w, rawExcerpt, startSec, endSec, durSec, heuristics };
    })
    .filter((w) => w.rawExcerpt.split(/\s+/).length >= 10 || windows.length === 1)
    .sort((a, b) => b.heuristics.heuristic_score - a.heuristics.heuristic_score);

  const selected: typeof scored = [];
  for (const cand of scored) {
    const overlaps = selected.some((s) => !(cand.eIdx < s.sIdx || cand.sIdx > s.eIdx));
    if (!overlaps) selected.push(cand);
    if (selected.length === 4) break;
  }

  const normFull = fullTranscript.replace(/\s+/g, " ").toLowerCase();

  return selected.map((item, idx) => {
    const mainSeg = item.bucket.find((s) => (s.speaker || "").toLowerCase() !== "host") || item.bucket[0];
    const leadSentence = (mainSeg.text.split(/(?<=[.!?])\s+/)[0] || mainSeg.text).slice(0, 160);
    const cleanedLead = leadSentence.replace(/-/g, " ").replace(/[^A-Za-z0-9 ]/g, "");
    const words = cleanedLead.split(/\s+/).filter((w) => w.length > 2).slice(0, 6);
    const topic = words.length > 0 ? words.join(" ").charAt(0).toUpperCase() + words.join(" ").slice(1) : `Passage ${idx + 1}`;
    const speakerName = mainSeg.speaker || speakerFallback;
    const tags = item.heuristics.editorial_tags;

    return {
      id: `clip-${idx + 1}`,
      title: topic,
      start_segment_idx: item.sIdx,
      end_segment_idx: item.eIdx,
      start_sec: item.startSec,
      end_sec: item.endSec,
      timestamp_start: hasTimestamps ? formatTimestamp(item.startSec) : null,
      timestamp_end: hasTimestamps ? formatTimestamp(item.endSec) : null,
      duration: item.durSec !== null ? `${Math.round(item.durSec)}s` : null,
      duration_sec: item.durSec,
      speaker: speakerName,
      original_excerpt: item.rawExcerpt,
      verified_in_transcript: normFull.includes(mainSeg.text.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 50)),
      suggested_hook: leadSentence,
      hook_assessment: tags.includes("Strong opening")
        ? "Strong opening phrase found directly at the start of this turn."
        : "Opens mid-thought; consider a 2-second title card for viewer context.",
      context: `Turn #${item.sIdx + 1} from ${title}${hasTimestamps && item.startSec !== null ? ` (${formatTimestamp(item.startSec)})` : " (untimed passage)"}`,
      reason: `Matched heuristic criteria: ${tags.join(", ") || "Coherent self-contained passage"}`,
      alternative_titles: [`${speakerName}: ${topic}`, `Why ${topic.toLowerCase()} matters`],
      thumbnail_text: words.slice(0, 3).join(" ").toUpperCase() || "CUTTING ROOM",
      editing_notes: `Trim cleanly before '${leadSentence.slice(0, 45)}...'. Remove filler breaths and hold 0.5s after closing sentence.`,
      b_roll_suggestions: `Display a clean lower-third for ${speakerName} and visual context matching '${topic}'.`,
      caption_draft: `From ${title}: ${leadSentence}`,
      social_copy: {
        linkedin: `Takeaway from ${title} (${speakerName}):\n\n"${leadSentence}"`,
        x_post: `"${leadSentence.slice(0, 210)}" — ${speakerName}`,
        short_caption: `${leadSentence.slice(0, 140)} (${title})`,
      },
      srt_content: hasTimestamps ? buildSrtFromSegments(item.bucket, item.startSec, item.endSec) : null,
      editorial_assessment: item.heuristics,
    };
  });
}
