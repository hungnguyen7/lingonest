"""Settings loaded from environment variables."""
import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    api_token: str
    llm_base_url: str = "http://localhost:11434/v1"
    llm_model: str = "qwen3:4b-instruct"
    llm_api_key: str = ""
    llm_key_from_client: bool = False  # each request brings its own key (X-LLM-Key)
    llm_no_think: bool = False
    llm_timeout: float = 120.0
    max_input_chars: int = 5000


def _bool(value: str) -> bool:
    return value.strip().lower() in {"1", "true", "yes", "on"}


def load_settings(env=os.environ) -> Settings:
    token = env.get("API_TOKEN", "").strip()
    if not token:
        raise ValueError("API_TOKEN must be set: the server never runs without auth")
    d = Settings.__dataclass_fields__
    return Settings(
        api_token=token,
        llm_base_url=env.get("LLM_BASE_URL", d["llm_base_url"].default),
        llm_model=env.get("LLM_MODEL", d["llm_model"].default),
        llm_api_key=env.get("LLM_API_KEY", ""),
        llm_key_from_client=_bool(env.get("LLM_KEY_FROM_CLIENT", "false")),
        llm_no_think=_bool(env.get("LLM_NO_THINK", "false")),
        llm_timeout=float(env.get("LLM_TIMEOUT", d["llm_timeout"].default)),
        max_input_chars=int(env.get("MAX_INPUT_CHARS", d["max_input_chars"].default)),
    )
