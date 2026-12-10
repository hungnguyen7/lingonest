"""LingoNest HTTP API."""
import json
import secrets
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, field_validator

from .config import Settings, load_settings
from .llm import LLMClient, LLMError, LLMKeyError
from .lookup import parse_lookup
from .prompts import LANGUAGES, TONES, build_messages, resolve_target

SITE_DIR = Path(__file__).resolve().parent.parent / "site"

VERSION = "0.4.0"
MAX_WORD_CHARS = 64
MAX_CONTEXT_CHARS = 1000
MAX_STYLE_CHARS = 300
DEFAULT_TEMPERATURE = 0.2
RETRY_TEMPERATURE = 0.7  # retries ask for a different wording
KEY_REJECTED = "LLM API key rejected by the model provider"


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


class RewriteRequest(TextRequest):
    tone: str = "formal"
    style: str | None = None  # free-text style; replaces the tone when set

    @field_validator("style")
    @classmethod
    def short_style(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip()
        if not v:
            raise ValueError("style must not be empty")
        if len(v) > MAX_STYLE_CHARS:
            raise ValueError(f"style must be at most {MAX_STYLE_CHARS} characters")
        return v

    @field_validator("tone")
    @classmethod
    def preset_tone(cls, v: str) -> str:
        if v not in TONES:
            raise ValueError(f"tone must be one of: {', '.join(TONES)}")
        return v


class LookupRequest(BaseModel):
    word: str
    context: str = ""
    target: Literal["auto", "en", "vi"] = "auto"

    @field_validator("word")
    @classmethod
    def short_word(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("word must not be empty")
        if len(v) > MAX_WORD_CHARS:
            raise ValueError(f"word must be at most {MAX_WORD_CHARS} characters")
        return v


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

    def sent_key(request: Request) -> str | None:
        return request.headers.get("x-llm-key", "").strip() or None

    def llm_key(request: Request) -> str | None:
        """The caller's own LLM key, required when LLM_KEY_FROM_CLIENT is on."""
        if not settings.llm_key_from_client:
            return None
        key = sent_key(request)
        if not key:
            raise HTTPException(401, "missing LLM API key")
        return key

    def check_length(text: str):
        if len(text) > settings.max_input_chars:
            raise HTTPException(413, f"text exceeds {settings.max_input_chars} characters")

    async def respond(messages, req: TextRequest, meta: dict, key: str | None):
        temperature = RETRY_TEMPERATURE if req.retry else DEFAULT_TEMPERATURE
        if not req.stream:
            try:
                result = "".join([c async for c in llm.stream(messages, temperature,
                                                              api_key=key)])
            except LLMKeyError:
                raise HTTPException(401, KEY_REJECTED)
            except LLMError as e:
                raise HTTPException(502, str(e))
            return {"result": result.strip(), **meta}

        async def events():
            def ev(obj):
                return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"
            if meta:
                yield ev({"type": "meta", **meta})
            try:
                async for chunk in llm.stream(messages, temperature, api_key=key):
                    yield ev({"type": "delta", "text": chunk})
            except LLMKeyError:
                yield ev({"type": "error", "message": KEY_REJECTED})
                return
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
    async def info(request: Request):
        data = {
            "name": "lingonest",
            "version": VERSION,
            "model": llm.model,
            "modes": ["translate", "correct", "explain", "rewrite", "lookup"],
            "tones": list(TONES),
            "languages": list(LANGUAGES),
            "max_input_chars": settings.max_input_chars,
            "max_style_chars": MAX_STYLE_CHARS,
            "llm_key_required": settings.llm_key_from_client,
        }
        key = sent_key(request)
        if settings.llm_key_from_client and key:
            try:
                data["llm_key_ok"] = await llm.check_key(key)
            except LLMError as e:
                raise HTTPException(502, str(e))
        return data

    @app.post("/v1/translate", dependencies=[Depends(require_token)])
    async def translate(req: TranslateRequest, key: str | None = Depends(llm_key)):
        check_length(req.text)
        target = resolve_target(req.text, req.target)
        messages = build_messages("translate", req.text, target, settings.llm_no_think)
        return await respond(messages, req, {"target": target}, key)

    @app.post("/v1/correct", dependencies=[Depends(require_token)])
    async def correct(req: CorrectRequest, key: str | None = Depends(llm_key)):
        check_length(req.text)
        messages = build_messages("correct", req.text, None, settings.llm_no_think)
        return await respond(messages, req, {}, key)

    @app.post("/v1/explain", dependencies=[Depends(require_token)])
    async def explain(req: ExplainRequest, key: str | None = Depends(llm_key)):
        check_length(req.text)
        check_length(req.corrected)
        messages = build_messages("explain", req.text, req.lang, settings.llm_no_think,
                                  corrected=req.corrected)
        return await respond(messages, req, {}, key)

    @app.post("/v1/rewrite", dependencies=[Depends(require_token)])
    async def rewrite(req: RewriteRequest, key: str | None = Depends(llm_key)):
        check_length(req.text)
        messages = build_messages("rewrite", req.text, None, settings.llm_no_think,
                                  tone=req.tone, style=req.style)
        return await respond(messages, req, {} if req.style else {"tone": req.tone}, key)

    @app.post("/v1/lookup", dependencies=[Depends(require_token)])
    async def lookup(req: LookupRequest, key: str | None = Depends(llm_key)):
        target = resolve_target(req.word, req.target)
        context = req.context.strip()[:MAX_CONTEXT_CHARS]
        messages = build_messages("lookup", req.word, target, settings.llm_no_think,
                                  context=context or None)
        error = None
        for _ in range(2):  # small models occasionally emit broken JSON: retry once
            try:
                raw = "".join([c async for c in llm.stream(messages, DEFAULT_TEMPERATURE,
                                                            json_mode=True, api_key=key)])
                return {**parse_lookup(raw), "lang": target}
            except LLMKeyError:
                raise HTTPException(401, KEY_REJECTED)
            except LLMError as e:
                raise HTTPException(502, str(e))
            except ValueError as e:
                error = e
        raise HTTPException(502, f"model returned an invalid dictionary entry: {error}")

    # The landing page, at / of the same hostname. Mounted last: the API routes above win.
    if SITE_DIR.is_dir():
        app.mount("/", StaticFiles(directory=SITE_DIR, html=True), name="site")

    return app


def build_from_env() -> FastAPI:
    s = load_settings()
    llm = LLMClient(s.llm_base_url, s.llm_model, s.llm_api_key, s.llm_timeout)
    return create_app(s, llm)
