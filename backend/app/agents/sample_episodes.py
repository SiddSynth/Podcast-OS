"""Clearly labelled fictional demonstration episodes and dossiers for PodcastOS.

These examples avoid attributing unverified dialogue or invented biographies
to real living public figures.
"""

from pathlib import Path

SAMPLE_EPISODE_1 = {
    "id": "sample-ep-014",
    "title": "Ep. 014 — Maya Nair on Field Recording & Designing Quiet Rooms",
    "guest_name": "Maya Nair (Fictional Demo Guest)",
    "company": "Loomcraft Audio (Fictional Studio)",
    "source_type": "sample",
    "is_sample": True,
    "raw_transcript": Path(__file__).with_name("maya.srt").read_text(encoding="utf-8"),
}

SAMPLE_EPISODE_2 = {
    "id": "sample-ep-009",
    "title": "Ep. 009 — Rohan Kulkarni on Why Bus Lanes Beat Concrete Flyovers",
    "guest_name": "Rohan Kulkarni (Fictional Demo Guest)",
    "company": "CivicGrid Mobility Lab (Fictional)",
    "source_type": "sample",
    "is_sample": True,
    "raw_transcript": Path(__file__).with_name("rohan.srt").read_text(encoding="utf-8"),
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
