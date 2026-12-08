import os
from typing import Optional
from google import genai
from google.genai import types
from backend.app.config import settings


class BaseAgent:
    def __init__(self):
        self.api_key = settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY") or ""
        self.model_name = settings.GEMINI_MODEL or os.environ.get("GEMINI_MODEL") or "gemini-flash-latest"
        self.is_mock = not bool(self.api_key)
        self.client: Optional[genai.Client] = None
        self.last_token_count: Optional[int] = None
        self.last_error: Optional[str] = None

        if not self.is_mock:
            try:
                self.client = genai.Client(api_key=self.api_key)
            except Exception as exc:
                self.last_error = f"Failed to initialize Gemini client: {exc}"
                self.is_mock = True

    def call_llm(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        response_mime_type: Optional[str] = None,
    ) -> str:
        if self.is_mock or not self.client:
            raise RuntimeError("Gemini API key is not configured.")

        config_kwargs = {}
        if system_instruction:
            config_kwargs["system_instruction"] = system_instruction
        if response_mime_type:
            config_kwargs["response_mime_type"] = response_mime_type

        config = types.GenerateContentConfig(**config_kwargs) if config_kwargs else None

        response = self.client.models.generate_content(
            model=self.model_name,
            contents=prompt,
            config=config,
        )

        usage = getattr(response, "usage_metadata", None)
        if usage is not None:
            total = getattr(usage, "total_token_count", None)
            self.last_token_count = int(total) if total is not None else None
        else:
            self.last_token_count = None

        text = getattr(response, "text", None)
        if not text:
            raise RuntimeError("Gemini returned an empty response.")
        return text
