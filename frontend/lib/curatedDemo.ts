export interface TranscriptSegment {
  index: number;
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

export const CURATED_DEMO_EPISODE: EpisodeSession = {
  id: "demo-ep-014",
  title: "Ep. 014 — Maya Nair on Field Recording & Designing Quiet Rooms",
  guest_name: "Maya Nair (Fictional Demo Guest)",
  source_type: "sample",
  youtube_url: null,
  youtube_video_id: null,
  has_timestamps: true,
  is_sample: true,
  execution_mode: "demo",
  raw_transcript:
    "[00:00:08] Host: Maya, before you started building microphones at Loomcraft Audio, you spent six years recording train stations and monsoon drains in Kochi. What did field recording teach you that studio engineering never could?\n" +
    "[00:00:24] Maya Nair: In a treated vocal booth you trick yourself into thinking silence is the absence of sound. Out by a ferry jetty at five in the morning, you learn that silence is actually just low-frequency order. The moment a diesel generator kicks in three streets away, it masks the entire midrange of a human voice. Most creators try to fix bad rooms with aggressive noise gates in post, which makes speech sound like it's underwater.\n" +
    "[00:01:02] Host: That's the exact trap beginners fall into—buying an expensive condenser mic for an echoey bedroom.\n" +
    "[00:01:14] Maya Nair: Exactly. If you hand a creator a four-hundred-dollar bright condenser mic inside a bare concrete apartment, all you did was buy a higher-resolution photograph of their drywall reflections. A ninety-dollar dynamic mic paired with a heavy moving blanket behind the speaker beats a flagship studio microphone in an untreated room ten times out of ten.\n" +
    "[00:01:48] Host: Why did Loomcraft abandon wireless USB receivers for your second hardware prototype?\n" +
    "[00:01:58] Maya Nair: Because podcasters don't quit shows over a three-decibel difference in noise floor. They quit because a firmware update dropped their channel twenty minutes into the best interview of their year. Reliability is an acoustic feature. When a host stops worrying about battery percentage or Bluetooth interference, they actually listen to the person sitting across the table—and that's where the real conversation starts.\n" +
    "[00:02:41] Host: Let's talk about editing. When you listen back to a two-hour interview, how do you decide what stays and what gets cut?\n" +
    "[00:02:53] Maya Nair: I look for the moment a guest stops rehearsing their public bio and corrects themselves mid-sentence. Whenever someone says 'actually, wait, that's not why we did it,' lean in. Listeners can smell a polished talking point in four seconds. What keeps them around for an hour is watching a smart person think out loud in real time.\n" +
    "[00:03:32] Host: Do you ever regret cutting a clever tangent just to keep an episode tight?\n" +
    "[00:03:40] Maya Nair: All the time, until I started treating the cutting room as a second writing pass rather than a trash can. A tangent that derails a forty-minute arc might be the cleanest ninety-second standalone clip you publish all month. Good conversations deserve a second life—just not always in the exact order they were recorded.\n" +
    "[00:04:18] Host: What is one piece of advice you give independent creators starting with almost no budget?\n" +
    "[00:04:28] Maya Nair: Record ten episodes before you design cover art, buy acoustic foam panels, or shop for sponsors. Your first ten conversations teach you what questions you actually care enough to ask twice. Everything else is set dressing.",
  segments_json: [
    {
      index: 0,
      speaker: "Host",
      text: "Maya, before you started building microphones at Loomcraft Audio, you spent six years recording train stations and monsoon drains in Kochi. What did field recording teach you that studio engineering never could?",
      start_sec: 8,
      end_sec: 24,
      timestamp: "00:08",
      timestamp_end: "00:24",
    },
    {
      index: 1,
      speaker: "Maya Nair",
      text: "In a treated vocal booth you trick yourself into thinking silence is the absence of sound. Out by a ferry jetty at five in the morning, you learn that silence is actually just low-frequency order. The moment a diesel generator kicks in three streets away, it masks the entire midrange of a human voice. Most creators try to fix bad rooms with aggressive noise gates in post, which makes speech sound like it's underwater.",
      start_sec: 24,
      end_sec: 62,
      timestamp: "00:24",
      timestamp_end: "01:02",
    },
    {
      index: 2,
      speaker: "Host",
      text: "That's the exact trap beginners fall into—buying an expensive condenser mic for an echoey bedroom.",
      start_sec: 62,
      end_sec: 74,
      timestamp: "01:02",
      timestamp_end: "01:14",
    },
    {
      index: 3,
      speaker: "Maya Nair",
      text: "Exactly. If you hand a creator a four-hundred-dollar bright condenser mic inside a bare concrete apartment, all you did was buy a higher-resolution photograph of their drywall reflections. A ninety-dollar dynamic mic paired with a heavy moving blanket behind the speaker beats a flagship studio microphone in an untreated room ten times out of ten.",
      start_sec: 74,
      end_sec: 108,
      timestamp: "01:14",
      timestamp_end: "01:48",
    },
    {
      index: 4,
      speaker: "Host",
      text: "Why did Loomcraft abandon wireless USB receivers for your second hardware prototype?",
      start_sec: 108,
      end_sec: 118,
      timestamp: "01:48",
      timestamp_end: "01:58",
    },
    {
      index: 5,
      speaker: "Maya Nair",
      text: "Because podcasters don't quit shows over a three-decibel difference in noise floor. They quit because a firmware update dropped their channel twenty minutes into the best interview of their year. Reliability is an acoustic feature. When a host stops worrying about battery percentage or Bluetooth interference, they actually listen to the person sitting across the table—and that's where the real conversation starts.",
      start_sec: 118,
      end_sec: 161,
      timestamp: "01:58",
      timestamp_end: "02:41",
    },
    {
      index: 6,
      speaker: "Host",
      text: "Let's talk about editing. When you listen back to a two-hour interview, how do you decide what stays and what gets cut?",
      start_sec: 161,
      end_sec: 173,
      timestamp: "02:41",
      timestamp_end: "02:53",
    },
    {
      index: 7,
      speaker: "Maya Nair",
      text: "I look for the moment a guest stops rehearsing their public bio and corrects themselves mid-sentence. Whenever someone says 'actually, wait, that's not why we did it,' lean in. Listeners can smell a polished talking point in four seconds. What keeps them around for an hour is watching a smart person think out loud in real time.",
      start_sec: 173,
      end_sec: 212,
      timestamp: "02:53",
      timestamp_end: "03:32",
    },
    {
      index: 8,
      speaker: "Host",
      text: "Do you ever regret cutting a clever tangent just to keep an episode tight?",
      start_sec: 212,
      end_sec: 220,
      timestamp: "03:32",
      timestamp_end: "03:40",
    },
    {
      index: 9,
      speaker: "Maya Nair",
      text: "All the time, until I started treating the cutting room as a second writing pass rather than a trash can. A tangent that derails a forty-minute arc might be the cleanest ninety-second standalone clip you publish all month. Good conversations deserve a second life—just not always in the exact order they were recorded.",
      start_sec: 220,
      end_sec: 258,
      timestamp: "03:40",
      timestamp_end: "04:18",
    },
    {
      index: 10,
      speaker: "Host",
      text: "What is one piece of advice you give independent creators starting with almost no budget?",
      start_sec: 258,
      end_sec: 268,
      timestamp: "04:18",
      timestamp_end: "04:28",
    },
    {
      index: 11,
      speaker: "Maya Nair",
      text: "Record ten episodes before you design cover art, buy acoustic foam panels, or shop for sponsors. Your first ten conversations teach you what questions you actually care enough to ask twice. Everything else is set dressing.",
      start_sec: 268,
      end_sec: 290,
      timestamp: "04:28",
      timestamp_end: "04:50",
    },
  ],
  clips_json: [
    {
      id: "demo-clip-1",
      title: "Drywall Reflections: $90 Dynamic vs $400 Condenser",
      start_segment_idx: 2,
      end_segment_idx: 3,
      start_sec: 62,
      end_sec: 108,
      timestamp_start: "01:02",
      timestamp_end: "01:48",
      duration: "46s",
      duration_sec: 46,
      speaker: "Maya Nair",
      original_excerpt:
        "Host: That's the exact trap beginners fall into—buying an expensive condenser mic for an echoey bedroom. Maya Nair: Exactly. If you hand a creator a four-hundred-dollar bright condenser mic inside a bare concrete apartment, all you did was buy a higher-resolution photograph of their drywall reflections. A ninety-dollar dynamic mic paired with a heavy moving blanket behind the speaker beats a flagship studio microphone in an untreated room ten times out of ten.",
      verified_in_transcript: true,
      suggested_hook: "Why a $90 dynamic mic beats a $400 condenser in an untreated bedroom.",
      hook_assessment: "Strong concrete price contrast in the opening setup; stands alone with no episode backstory.",
      context: "Turn #3–4 from Ep. 014 (01:02–01:48) discussing room reflections vs mic upgrades.",
      reason: "Clear practical trade-off with vivid visual metaphor ('higher-resolution photograph of drywall reflections').",
      alternative_titles: [
        "Stop Buying Condenser Mics for Bare Concrete Rooms",
        "The Moving Blanket vs $400 Studio Mic Test",
      ],
      thumbnail_text: "$90 MIC > $400 MIC",
      editing_notes: "Open directly on Host prompt at 01:02, tighten breath before 'Exactly.', hold 0.5s after 'ten times out of ten.'",
      b_roll_suggestions: "Show side-by-side bare drywall room sketch vs moving blanket acoustic setup when prices are mentioned.",
      caption_draft: "From Ep. 014 with Maya Nair: Why room reflections matter more than mic price in a home studio.",
      social_copy: {
        linkedin:
          "Practical studio note from Ep. 014 (Maya Nair): A $400 condenser in a bare apartment just captures higher-resolution drywall echo. Room treatment + a $90 dynamic mic wins.",
        x_post:
          "\"All you did was buy a higher-resolution photograph of their drywall reflections.\" — Maya Nair on condenser mics in untreated rooms.",
        short_caption: "Why a $90 dynamic mic + moving blanket beats a $400 condenser in an echoey room (Ep. 014).",
      },
      srt_content:
        "1\n00:00:00,000 --> 00:00:12,000\nHost: That's the exact trap beginners fall into—buying an expensive condenser mic for an echoey bedroom.\n\n2\n00:00:12,000 --> 00:00:46,000\nMaya Nair: Exactly. If you hand a creator a four-hundred-dollar bright condenser mic inside a bare concrete apartment, all you did was buy a higher-resolution photograph of their drywall reflections.",
      editorial_assessment: {
        heuristic_score: 90,
        editorial_tags: ["Strong opening", "Standalone clarity", "Novelty", "Discussion potential"],
        criteria_breakdown: [
          { label: "Strong opening", met: true, weight: 15, reason: "Concrete trap framing in first sentence." },
          { label: "Standalone clarity", met: true, weight: 15, reason: "Self-contained 75-word explanation." },
          { label: "Emotional intensity", met: false, weight: 10, reason: "Measured analytical tone rather than emotional peak." },
          { label: "Novelty", met: true, weight: 10, reason: "Specific price comparison ($90 vs $400) and metaphor." },
          { label: "Discussion potential", met: true, weight: 10, reason: "Challenges common beginner gear advice." },
        ],
        scoring_note: "Heuristic editorial score based on structure and specificity—not a prediction of views or retention.",
        timing_verified: true,
        duration_sec: 46,
      },
    },
    {
      id: "demo-clip-2",
      title: "Reliability Is an Acoustic Feature",
      start_segment_idx: 4,
      end_segment_idx: 5,
      start_sec: 108,
      end_sec: 161,
      timestamp_start: "01:48",
      timestamp_end: "02:41",
      duration: "53s",
      duration_sec: 53,
      speaker: "Maya Nair",
      original_excerpt:
        "Host: Why did Loomcraft abandon wireless USB receivers for your second hardware prototype? Maya Nair: Because podcasters don't quit shows over a three-decibel difference in noise floor. They quit because a firmware update dropped their channel twenty minutes into the best interview of their year. Reliability is an acoustic feature. When a host stops worrying about battery percentage or Bluetooth interference, they actually listen to the person sitting across the table—and that's where the real conversation starts.",
      verified_in_transcript: true,
      suggested_hook: "Why podcasters actually quit—and it isn't audio noise floor.",
      hook_assessment: "Strong hook. Needs a little context on why wired reliability protects host attention.",
      context: "Turn #5–6 from Ep. 014 (01:48–02:41) on dropping wireless receivers.",
      reason: "Connects technical hardware reliability directly to interview presence.",
      alternative_titles: [
        "Reliability Is an Acoustic Feature",
        "Why Firmware Dropouts Kill More Shows Than Noise Floor",
      ],
      thumbnail_text: "CABLES SAVE SHOWS",
      editing_notes: "Cut at 01:48 question; emphasize 'Reliability is an acoustic feature' with a crisp lower-third quote.",
      b_roll_suggestions: "Cutaway of XLR cable locking click vs wireless battery warning indicator.",
      caption_draft: "Why Loomcraft dropped wireless receivers: when hosts stop troubleshooting gear, they start listening.",
      social_copy: {
        linkedin:
          "From Ep. 014: Creators rarely abandon a podcast over 3dB of noise floor—they burn out when gear drops mid-interview. Reliability frees attention for listening.",
        x_post: "\"Reliability is an acoustic feature.\" — Maya Nair (Ep. 014 Demo).",
        short_caption: "Why wired reliability protects better conversations (Ep. 014).",
      },
      srt_content:
        "1\n00:00:00,000 --> 00:00:10,000\nHost: Why did Loomcraft abandon wireless USB receivers for your second hardware prototype?\n\n2\n00:00:10,000 --> 00:00:53,000\nMaya Nair: Because podcasters don't quit shows over a three-decibel difference in noise floor. They quit because a firmware update dropped their channel twenty minutes into the best interview of their year.",
      editorial_assessment: {
        heuristic_score: 85,
        editorial_tags: ["Strong opening", "Standalone clarity", "Emotional intensity", "Discussion potential"],
        criteria_breakdown: [
          { label: "Strong opening", met: true, weight: 15, reason: "Direct hardware decision prompt." },
          { label: "Standalone clarity", met: true, weight: 15, reason: "Complete cause-and-effect arc." },
          { label: "Emotional intensity", met: true, weight: 10, reason: "Captures real frustration of dropped recordings." },
          { label: "Novelty", met: false, weight: 10, reason: "Qualitative design argument." },
          { label: "Discussion potential", met: true, weight: 10, reason: "Wired vs wireless creator workflow debate." },
        ],
        scoring_note: "Heuristic editorial score based on structure and specificity—not a prediction of views or retention.",
        timing_verified: true,
        duration_sec: 53,
      },
    },
    {
      id: "demo-clip-3",
      title: "The Cutting Room Is a Second Writing Pass",
      start_segment_idx: 8,
      end_segment_idx: 9,
      start_sec: 212,
      end_sec: 258,
      timestamp_start: "03:32",
      timestamp_end: "04:18",
      duration: "46s",
      duration_sec: 46,
      speaker: "Maya Nair",
      original_excerpt:
        "Host: Do you ever regret cutting a clever tangent just to keep an episode tight? Maya Nair: All the time, until I started treating the cutting room as a second writing pass rather than a trash can. A tangent that derails a forty-minute arc might be the cleanest ninety-second standalone clip you publish all month. Good conversations deserve a second life—just not always in the exact order they were recorded.",
      verified_in_transcript: true,
      suggested_hook: "A tangent that hurts a 40-minute episode might be your best 90-second clip.",
      hook_assessment: "Short, memorable editorial thesis directly from the episode.",
      context: "Turn #9–10 from Ep. 014 (03:32–04:18) on post-production structure.",
      reason: "Articulates the core philosophy of non-linear editing and clip curation.",
      alternative_titles: [
        "Treat the Cutting Room as a Second Writing Pass",
        "Why Cut Tangents Make the Best Standalone Clips",
      ],
      thumbnail_text: "SECOND WRITING PASS",
      editing_notes: "Highlight 'second writing pass' on screen; clean cut after 'in the exact order they were recorded.'",
      b_roll_suggestions: "Timeline trim preview showing a removed tangent moving onto a standalone clip track.",
      caption_draft: "Good conversations deserve a second life—just not always in the exact order they were recorded.",
      social_copy: {
        linkedin:
          "Editing insight from Ep. 014: Cutting a tangent from the main episode isn't wasting it. Moved to its own 90-second frame, that tangent often becomes the clearest standalone clip.",
        x_post: "\"Good conversations deserve a second life—just not always in the exact order they were recorded.\"",
        short_caption: "Treat the cutting room as a second writing pass, not a trash can.",
      },
      srt_content:
        "1\n00:00:00,000 --> 00:00:08,000\nHost: Do you ever regret cutting a clever tangent just to keep an episode tight?\n\n2\n00:00:08,000 --> 00:00:46,000\nMaya Nair: All the time, until I started treating the cutting room as a second writing pass rather than a trash can.",
      editorial_assessment: {
        heuristic_score: 82,
        editorial_tags: ["Strong opening", "Standalone clarity", "Discussion potential"],
        criteria_breakdown: [
          { label: "Strong opening", met: true, weight: 15, reason: "Relatable editor dilemma in question." },
          { label: "Standalone clarity", met: true, weight: 15, reason: "Self-contained 68-word reflection." },
          { label: "Emotional intensity", met: false, weight: 10, reason: "Reflective editorial tone." },
          { label: "Novelty", met: false, weight: 10, reason: "Conceptual editing reframe." },
          { label: "Discussion potential", met: true, weight: 10, reason: "Resonates with podcast editors and writers." },
        ],
        scoring_note: "Heuristic editorial score based on structure and specificity—not a prediction of views or retention.",
        timing_verified: true,
        duration_sec: 46,
      },
    },
  ],
  shortlisted_clips_json: [],
};

export const CURATED_DEMO_DOSSIER = {
  guest_name: "Maya Nair",
  company: "Loomcraft Audio (Fictional Demo)",
  execution_mode: "demo" as const,
  is_sample: true,
  status: "completed",
  notice: "Curated fictional demonstration dossier. Use live guest research for real guests.",
  summary:
    "Maya Nair is a fictional acoustic designer and co-founder of Loomcraft Audio, a small hardware workshop known for rugged dynamic podcast microphones and room-first recording guides. Before founding Loomcraft, she spent six years capturing environmental field recordings across coastal transit hubs in Kochi.",
  verified_background: [
    {
      fact: "Spent six years doing environmental field recording before moving into podcast hardware design.",
      source_label: "Demo Show Notes — Ep. 014",
      source_url: null,
      verified: true,
    },
    {
      fact: "Co-founded Loomcraft Audio (fictional demo company) focusing on dynamic broadcast microphones and wired reliability.",
      source_label: "Demo Production Brief",
      source_url: null,
      verified: true,
    },
    {
      fact: "Advocates room-treatment basics and mic placement over expensive condenser upgrades in untreated rooms.",
      source_label: "Ep. 014 Transcript [00:01:14]",
      source_url: null,
      verified: true,
    },
  ],
  career_timeline: [
    { year: "Year 1–6", event: "Environmental field recordist capturing transit, harbor, and monsoon soundscapes." },
    { year: "Year 7", event: "Co-founded Loomcraft Audio after noticing podcasters struggling in bare apartments." },
    { year: "Year 9", event: "Shifted hardware roadmap away from wireless USB dongles toward zero-dropout wired XLR/USB-C." },
  ],
  themes: [
    "Room acoustics before microphone upgrades",
    "Hardware reliability as an editorial enabler",
    "Treating editing as a second writing pass",
    "Why first-time creators over-invest in set dressing",
  ],
  discussion_angles: [
    "Challenge the spec-sheet arms race in creator gear reviews.",
    "Explore how technical friction breaks host listening during sensitive interviews.",
    "Compare field recording patience with long-form podcast pacing.",
  ],
  sources: [
    {
      title: "Curated Demo Brief — Ep. 014 Production Notes (Fictional)",
      url: "",
      snippet: "Fictional demonstration material prepared for PodcastOS onboarding without API keys.",
      provider: "curated_demo",
    },
  ],
  podcast_brief:
    "Suggested interview arc (Curated Demo angle): Start with sensory details from her Kochi field-recording years, pivot to why expensive microphones fail in untreated bedrooms, and close on how editing choices preserve real human hesitation.",
  questions: [
    {
      category: "Ice Breakers",
      questions: [
        "What sound from a 5 AM ferry jetty still shows up in how you tune microphones today?",
        "What is the most overhyped piece of creator gear you see in beginner setups?",
        "When you listen to a new podcast for ten seconds, what room mistake gives it away immediately?",
        "What non-audio craft taught you the most about patience?",
        "Do you ever miss working completely outside of studios?",
      ],
    },
    {
      category: "Craft & Origins",
      questions: [
        "What broke during an early recording session that convinced you to start Loomcraft?",
        "How did field recording change your definition of silence?",
        "Why do noise-gate plugins often hurt voice presence more than room echo does?",
        "What was the hardest hardware engineering compromise on your first prototype?",
        "Who taught you how to listen critically without obsessing over frequency charts?",
      ],
    },
    {
      category: "Product Strategy",
      questions: [
        "Why did you drop wireless receivers even though creators constantly ask for fewer cables?",
        "How do you convince a buyer that a $90 dynamic mic beats a $400 condenser in their bedroom?",
        "What did customer support tickets teach you that lab testing missed?",
        "Where do you draw the line between beginner-friendly defaults and pro controls?",
        "How do you price small-batch hardware without chasing venture scale?",
      ],
    },
    {
      category: "Editing & Storytelling",
      questions: [
        "Why do you treat the cutting room as a second writing pass?",
        "When a guest corrects themselves mid-sentence, why is that moment worth protecting?",
        "How do you rescue a great tangent without bloating the main episode arc?",
        "What makes a 60-second clip feel complete without sounding clickbaity?",
        "What editing habit do most podcast teams overdo?",
      ],
    },
    {
      category: "Contrarian & Future",
      questions: [
        "Why should new podcasters record ten episodes before buying acoustic foam or cover art?",
        "Will AI voice cleanup make acoustic discipline irrelevant—or make authentic rooms more recognizable?",
        "What conventional podcast growth advice should creators ignore in year one?",
        "How does hardware reliability change the emotional safety of an interview?",
        "If you were starting a show tomorrow with one laptop and one mic, what format would you pick?",
      ],
    },
  ],
};
