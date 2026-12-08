"""Clearly labelled fictional demonstration episodes and dossiers for PodcastOS.

These examples avoid attributing unverified dialogue or invented biographies
to real living public figures.
"""

SAMPLE_EPISODE_1 = {
    "id": "sample-ep-014",
    "title": "Ep. 014 — Maya Nair on Field Recording & Designing Quiet Rooms",
    "guest_name": "Maya Nair (Fictional Demo Guest)",
    "company": "Loomcraft Audio (Fictional Studio)",
    "source_type": "sample",
    "is_sample": True,
    "duration_sec": 348,
    "raw_transcript": (
        "[00:00:08] Host: Maya, before you started building microphones at Loomcraft Audio, you spent six years recording train stations and monsoon drains in Kochi. What did field recording teach you that studio engineering never could?\n"
        "[00:00:24] Maya Nair: In a treated vocal booth you trick yourself into thinking silence is the absence of sound. Out by a ferry jetty at five in the morning, you learn that silence is actually just low-frequency order. The moment a diesel generator kicks in three streets away, it masks the entire midrange of a human voice. Most creators try to fix bad rooms with aggressive noise gates in post, which makes speech sound like it's underwater.\n"
        "[00:01:02] Host: That's the exact trap beginners fall into—buying an expensive condenser mic for an echoey bedroom.\n"
        "[00:01:14] Maya Nair: Exactly. If you hand a creator a four-hundred-dollar bright condenser mic inside a bare concrete apartment, all you did was buy a higher-resolution photograph of their drywall reflections. A ninety-dollar dynamic mic paired with a heavy moving blanket behind the speaker beats a flagship studio microphone in an untreated room ten times out of ten.\n"
        "[00:01:48] Host: Why did Loomcraft abandon wireless USB receivers for your second hardware prototype?\n"
        "[00:01:58] Maya Nair: Because podcasters don't quit shows over a three-decibel difference in noise floor. They quit because a firmware update dropped their channel twenty minutes into the best interview of their year. Reliability is an acoustic feature. When a host stops worrying about battery percentage or Bluetooth interference, they actually listen to the person sitting across the table—and that's where the real conversation starts.\n"
        "[00:02:41] Host: Let's talk about editing. When you listen back to a two-hour interview, how do you decide what stays and what gets cut?\n"
        "[00:02:53] Maya Nair: I look for the moment a guest stops rehearsing their public bio and corrects themselves mid-sentence. Whenever someone says 'actually, wait, that's not why we did it,' lean in. Listeners can smell a polished talking point in four seconds. What keeps them around for an hour is watching a smart person think out loud in real time.\n"
        "[00:03:32] Host: Do you ever regret cutting a clever tangent just to keep an episode tight?\n"
        "[00:03:40] Maya Nair: All the time, until I started treating the cutting room as a second writing pass rather than a trash can. A tangent that derails a forty-minute arc might be the cleanest ninety-second standalone clip you publish all month. Good conversations deserve a second life—just not always in the exact order they were recorded.\n"
        "[00:04:18] Host: What is one piece of advice you give independent creators starting with almost no budget?\n"
        "[00:04:28] Maya Nair: Record ten episodes before you design cover art, buy acoustic foam panels, or shop for sponsors. Your first ten conversations teach you what questions you actually care enough to ask twice. Everything else is set dressing."
    ),
}

SAMPLE_EPISODE_2 = {
    "id": "sample-ep-009",
    "title": "Ep. 009 — Rohan Kulkarni on Why Bus Lanes Beat Concrete Flyovers",
    "guest_name": "Rohan Kulkarni (Fictional Demo Guest)",
    "company": "CivicGrid Mobility Lab (Fictional)",
    "source_type": "sample",
    "is_sample": True,
    "duration_sec": 215,
    "raw_transcript": (
        "[00:00:06] Host: Rohan, cities keep spending billions widening elevated highways, yet peak-hour commutes keep getting slower. Why?\n"
        "[00:00:18] Rohan Kulkarni: Because asphalt obeys induced demand, not wishful thinking. Adding two extra lanes to a flyover simply convinces suburban commuters to switch from trains back into single-occupancy cars until the new lane clogs to the exact same crawl within eighteen months.\n"
        "[00:00:48] Host: So what actually moves people faster without tearing down neighborhoods?\n"
        "[00:00:56] Rohan Kulkarni: Paint and signal priority. A single dedicated bus lane with camera enforcement carries more commuters per hour than four lanes of private sedans, at roughly three percent of the concrete cost. The catch isn't engineering—it's political courage to reallocate six meters of curb space.\n"
        "[00:01:36] Host: How do you convince skeptical drivers that bus priority helps them too?\n"
        "[00:01:46] Rohan Kulkarni: You don't lecture them about climate targets; you show them travel-time predictability. Nobody drives because they love traffic. They drive because an unscheduled bus makes them miss daycare pickup. Once transit arrives every four minutes like clockwork, mode shift happens quietly on its own."
    ),
}

SAMPLE_GUEST_DOSSIER_MAYA = {
    "guest_name": "Maya Nair",
    "company": "Loomcraft Audio (Fictional Demo)",
    "execution_mode": "demo",
    "is_sample": True,
    "notice": "Curated fictional demonstration dossier. Use live guest research for real guests.",
    "summary": (
        "Maya Nair is a fictional acoustic designer and co-founder of Loomcraft Audio, a small hardware workshop "
        "known for rugged dynamic podcast microphones and room-first recording guides. Before founding Loomcraft, "
        "she spent six years capturing environmental field recordings across coastal transit hubs in Kochi."
    ),
    "verified_background": [
        {
            "fact": "Spent six years doing environmental field recording before moving into podcast hardware design.",
            "source_label": "Demo Show Notes — Ep. 014",
            "source_url": None,
            "verified": True,
        },
        {
            "fact": "Co-founded Loomcraft Audio (fictional demo company) focusing on dynamic broadcast microphones and wired reliability.",
            "source_label": "Demo Production Brief",
            "source_url": None,
            "verified": True,
        },
        {
            "fact": "Advocates room-treatment basics and mic placement over expensive condenser upgrades in untreated rooms.",
            "source_label": "Ep. 014 Transcript [00:01:14]",
            "source_url": None,
            "verified": True,
        },
    ],
    "career_timeline": [
        {"year": "Year 1–6", "event": "Environmental field recordist capturing transit, harbor, and monsoon soundscapes."},
        {"year": "Year 7", "event": "Co-founded Loomcraft Audio after noticing podcasters struggling in bare apartments."},
        {"year": "Year 9", "event": "Shifted hardware roadmap away from wireless USB dongles toward zero-dropout wired XLR/USB-C."},
    ],
    "themes": [
        "Room acoustics before microphone upgrades",
        "Hardware reliability as an editorial enabler",
        "Treating editing as a second writing pass",
        "Why first-time creators over-invest in set dressing",
    ],
    "discussion_angles": [
        "Challenge the spec-sheet arms race in creator gear reviews.",
        "Explore how technical friction breaks host listening during sensitive interviews.",
        "Compare field recording patience with long-form podcast pacing.",
    ],
    "sources": [
        {
            "title": "Curated Demo Brief — Ep. 014 Production Notes (Fictional)",
            "url": "",
            "snippet": "Fictional demonstration material prepared for PodcastOS onboarding without API keys.",
            "provider": "curated_demo",
        }
    ],
    "podcast_brief": (
        "Suggested interview arc (AI/Curated Demo angle): Start with sensory details from her Kochi field-recording years, "
        "pivot to why expensive microphones fail in untreated bedrooms, and close on how editing choices preserve real human hesitation."
    ),
    "questions": [
        {
            "category": "Ice Breakers",
            "questions": [
                "What sound from a 5 AM ferry jetty still shows up in how you tune microphones today?",
                "What is the most overhyped piece of creator gear you see in beginner setups?",
                "When you listen to a new podcast for ten seconds, what room mistake gives it away immediately?",
                "What non-audio craft taught you the most about patience?",
                "Do you ever miss working completely outside of studios?",
            ],
        },
        {
            "category": "Craft & Origins",
            "questions": [
                "What broke during an early recording session that convinced you to start Loomcraft?",
                "How did field recording change your definition of silence?",
                "Why do noise-gate plugins often hurt voice presence more than room echo does?",
                "What was the hardest hardware engineering compromise on your first prototype?",
                "Who taught you how to listen critically without obsessing over frequency charts?",
            ],
        },
        {
            "category": "Product Strategy",
            "questions": [
                "Why did you drop wireless receivers even though creators constantly ask for fewer cables?",
                "How do you convince a buyer that a $90 dynamic mic beats a $400 condenser in their bedroom?",
                "What did customer support tickets teach you that lab testing missed?",
                "Where do you draw the line between beginner-friendly defaults and pro controls?",
                "How do you price small-batch hardware without chasing venture scale?",
            ],
        },
        {
            "category": "Editing & Storytelling",
            "questions": [
                "Why do you treat the cutting room as a second writing pass?",
                "When a guest corrects themselves mid-sentence, why is that moment worth protecting?",
                "How do you rescue a great tangent without bloating the main episode arc?",
                "What makes a 60-second clip feel complete without sounding clickbaity?",
                "What editing habit do most podcast teams overdo?",
            ],
        },
        {
            "category": "Contrarian & Future",
            "questions": [
                "Why should new podcasters record ten episodes before buying acoustic foam or cover art?",
                "Will AI voice cleanup make acoustic discipline irrelevant—or make authentic rooms more recognizable?",
                "What conventional podcast growth advice should creators ignore in year one?",
                "How does hardware reliability change the emotional safety of an interview?",
                "If you were starting a show tomorrow with one laptop and one mic, what format would you pick?",
            ],
        },
    ],
}
