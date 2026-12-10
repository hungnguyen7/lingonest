"""LingoNest HTTP API."""
import json
import secrets
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, field_validator

from .config import Settings, load_settings
from .llm import LLMClient, LLMError
from .prompts import LANGUAGES, build_messages, resolve_target

VERSION = "0.2.0"
DEFAULT_TEMPERATURE = 0.2
RETRY_TEMPERATURE = 0.7  # retries ask for a different wording


class TextRequest(BaseModel):
    text: str
    stream: bool = True
    retry: bool = False

    @field_validator("text")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("text must not be empty")
        return v


class TranslateRequest(TextRequest):
    target: Literal["auto", "en", "vi"] = "auto"


class CorrectRequest(TextRequest):
    pass


class ExplainRequest(TextRequest):
    corrected: str
    lang: Literal["en", "vi"] = "vi"


def create_app(settings: Settings, llm) -> FastAPI:
    app = FastAPI(title="LingoNest", version=VERSION)

    def require_token(request: Request):
        header = request.headers.get("authorization", "")
        scheme, _, token = header.partition(" ")
        if scheme.lower() != "bearer" or not secrets.compare_digest(
            token.encode(), settings.api_token.encode()
        ):
            raise HTTPException(401, "invalid or missing token")

    def check_length(text: str):
        if len(text) > settings.max_input_chars:
            raise HTTPException(413, f"text exceeds {settings.max_input_chars} characters")

    async def respond(messages, req: TextRequest, meta: dict):
        temperature = RETRY_TEMPERATURE if req.retry else DEFAULT_TEMPERATURE
        if not req.stream:
            try:
                result = "".join([c async for c in llm.stream(messages, temperature)])
            except LLMError as e:
                raise HTTPException(502, str(e))
            return {"result": result.strip(), **meta}

        async def events():
            def ev(obj):
                return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"
            if meta:
                yield ev({"type": "meta", **meta})
            try:
                async for chunk in llm.stream(messages, temperature):
                    yield ev({"type": "delta", "text": chunk})
            except LLMError as e:
                yield ev({"type": "error", "message": str(e)})
                return
            yield ev({"type": "done"})

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/v1/info", dependencies=[Depends(require_token)])
    def info():
        return {
            "name": "lingonest",
            "version": VERSION,
            "model": llm.model,
            "modes": ["translate", "correct", "explain"],
            "languages": list(LANGUAGES),
            "max_input_chars": settings.max_input_chars,
        }

    @app.post("/v1/translate", dependencies=[Depends(require_token)])
    async def translate(req: TranslateRequest):
        check_length(req.text)
        target = resolve_target(req.text, req.target)
        messages = build_messages("translate", req.text, target, settings.llm_no_think)
        return await respond(messages, req, {"target": target})

    @app.post("/v1/correct", dependencies=[Depends(require_token)])
    async def correct(req: CorrectRequest):
        check_length(req.text)
        messages = build_messages("correct", req.text, None, settings.llm_no_think)
        return await respond(messages, req, {})

    @app.post("/v1/explain", dependencies=[Depends(require_token)])
    async def explain(req: ExplainRequest):
        check_length(req.text)
        check_length(req.corrected)
        messages = build_messages("explain", req.text, req.lang, settings.llm_no_think,
                                  corrected=req.corrected)
        return await respond(messages, req, {})

    return app


def build_from_env() -> FastAPI:
    s = load_settings()
    llm = LLMClient(s.llm_base_url, s.llm_model, s.llm_api_key, s.llm_timeout)
    return create_app(s, llm)
