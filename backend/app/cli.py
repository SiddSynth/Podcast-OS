import argparse
import json
from backend.app.agents.guest_researcher import GuestResearcherAgent
from backend.app.agents.podcast_gpt import PodcastGPTAgent
from backend.app.agents.shorts_finder import ShortsFinderAgent
from backend.app.agents.repurposer import ContentRepurposerAgent
from backend.app.agents.sponsor_outreach import SponsorOutreachAgent


def main():
    parser = argparse.ArgumentParser(description="PodcastOS — The Cutting Room CLI")
    subparsers = parser.add_subparsers(dest="command", help="Available subcommands")

    p_research = subparsers.add_parser("research", help="Generate guest research board")
    p_research.add_argument("--name", required=True, help="Guest full name")
    p_research.add_argument("--company", default=None, help="Organization or company")
    p_research.add_argument("--demo", action="store_true", help="Load fictional demo dossier")

    p_query = subparsers.add_parser("query", help="Search indexed transcripts via ChromaDB")
    p_query.add_argument("--q", required=True, help="Search query")

    p_shorts = subparsers.add_parser("shorts", help="Identify clip candidates in transcript")
    p_shorts.add_argument("--file", default=None, help="Transcript file path")
    p_shorts.add_argument("--text", default=None, help="Direct transcript text")
    p_shorts.add_argument("--demo", action="store_true", help="Run on curated fictional demo episode")

    p_rep = subparsers.add_parser("repurpose", help="Repurpose transcript passage")
    p_rep.add_argument("--file", default=None, help="Transcript file path")
    p_rep.add_argument("--tone", default="Conversational", help="Editorial style")
    p_rep.add_argument("--demo", action="store_true", help="Run on curated fictional demo passage")

    p_spon = subparsers.add_parser("sponsor", help="Draft sponsor partnership brief")
    p_spon.add_argument("--brand", required=True, help="Brand name")
    p_spon.add_argument("--website", default=None, help="Brand website URL")
    p_spon.add_argument("--guest", default=None, help="Target episode guest")
    p_spon.add_argument("--goal", default=None, help="Campaign goal")
    p_spon.add_argument("--demo", action="store_true", help="Run curated demo outreach")

    args = parser.parse_args()

    if args.command == "research":
        agent = GuestResearcherAgent()
        result = agent.run(name=args.name, company=args.company, use_demo=args.demo)
        print(json.dumps(result, indent=2))
    elif args.command == "query":
        agent = PodcastGPTAgent()
        result = agent.search_and_chat(query=args.q)
        print(json.dumps(result, indent=2))
    elif args.command == "shorts":
        text = args.text
        if args.file:
            with open(args.file, "r", encoding="utf-8") as f:
                text = f.read()
        agent = ShortsFinderAgent()
        result = agent.run(transcript_text=text, use_demo=args.demo)
        print(json.dumps(result, indent=2))
    elif args.command == "repurpose":
        text = ""
        if args.file:
            with open(args.file, "r", encoding="utf-8") as f:
                text = f.read()
        agent = ContentRepurposerAgent()
        result = agent.run(transcript_text=text, tone=args.tone, use_demo=args.demo)
        print(json.dumps(result, indent=2))
    elif args.command == "sponsor":
        agent = SponsorOutreachAgent()
        result = agent.run(
            brand_name=args.brand,
            brand_website=args.website,
            campaign_goal=args.goal,
            target_guest=args.guest,
            use_demo=args.demo,
        )
        print(json.dumps(result, indent=2))
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
