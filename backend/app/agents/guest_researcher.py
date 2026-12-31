from backend.app.agents.dossier_engine import DossierEngine


class GuestResearcherAgent:
    def __init__(self):
        self.dossier_engine = DossierEngine()
        self.last_token_count = None

    def run(self, name, company=None, website=None, linkedin=None, twitter=None, use_demo=False):
        if use_demo:
            return self.dossier_engine.get_demo_dossier()
        sources = self.dossier_engine.gather_sources(name, company, website) if company or website else {}
        return self.dossier_engine.build_deterministic_dossier(name, company, sources)
