from backend.app.gemini import connection


class BaseAgent:
    def __init__(self, *, allow_gemini=False):
        self.is_mock = not allow_gemini
        self.last_token_count = None
        self.last_error = None

    def call_llm(self, prompt, system_instruction=None, response_mime_type=None):
        if self.is_mock:
            raise RuntimeError("Gemini is disabled for this request.")
        response, self.last_token_count = connection.draft(prompt, system_instruction, response_mime_type)
        return response
