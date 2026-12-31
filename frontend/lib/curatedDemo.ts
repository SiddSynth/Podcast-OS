import fixture from "./vercelBackend/sample.generated.json";

export interface TranscriptSegment {
  index: number;
  cue_id?: string;
  timing?: string;
  speaker?: string | null;
  text: string;
  start_sec?: number | null;
  end_sec?: number | null;
  timestamp?: string | null;
  timestamp_end?: string | null;
}

export interface EditorialCriterion {
  label: string;
  met: boolean;
  weight: number;
  reason: string;
}

export interface ClipCandidate {
  id: string;
  title: string;
  cue_ids?: string[];
  start_segment_idx?: number;
  end_segment_idx?: number;
  start_sec?: number | null;
  end_sec?: number | null;
  timestamp_start?: string | null;
  timestamp_end?: string | null;
  duration?: string | null;
  duration_sec?: number | null;
  speaker?: string | null;
  original_excerpt: string;
  verified_in_transcript: boolean;
  suggested_hook: string;
  hook_assessment: string;
  context: string;
  reason: string;
  alternative_titles: string[];
  thumbnail_text: string;
  editing_notes: string;
  b_roll_suggestions: string;
  caption_draft: string;
  social_copy: {
    linkedin?: string;
    x_post?: string;
    short_caption?: string;
  };
  srt_content?: string | null;
  editorial_assessment: {
    heuristic_score: number;
    editorial_tags: string[];
    criteria_breakdown: EditorialCriterion[];
    scoring_note: string;
    timing_verified: boolean;
    duration_sec?: number | null;
  };
}

export interface EpisodeSession {
  id: number | string;
  title: string;
  guest_name?: string | null;
  source_type: string;
  youtube_url?: string | null;
  youtube_video_id?: string | null;
  raw_transcript?: string | null;
  segments_json?: TranscriptSegment[];
  has_timestamps: boolean;
  research_report_id?: number | null;
  selected_questions_json?: Array<{ id: string; category: string; text: string }>;
  clips_json?: ClipCandidate[];
  shortlisted_clips_json?: ClipCandidate[];
  repurposed_drafts_json?: Record<string, unknown> | null;
  is_sample: boolean;
  execution_mode?: "live" | "deterministic" | "demo" | "unavailable";
}

export const CURATED_DEMO_EPISODE: EpisodeSession = { ...fixture.episode, execution_mode: "demo" };
export const CURATED_DEMO_DOSSIER = fixture.dossier;

export function sameClipSelection(left: ClipCandidate, right: ClipCandidate): boolean {
  return left.id === right.id
    && (left.start_sec ?? null) === (right.start_sec ?? null)
    && (left.end_sec ?? null) === (right.end_sec ?? null)
    && (left.cue_ids ?? []).join("|") === (right.cue_ids ?? []).join("|")
    && left.original_excerpt === right.original_excerpt;
}
