"""Client for an OpenAI-compatible chat completions backend."""
import json

import httpx


class ThinkFilter:
    """Removes <think>...</think> blocks from a stream of text chunks.

    Holds back any trailing text that could be the start of a tag, so tags
    split across chunks are still recognised.
    """

    OPEN, CLOSE = "<think>", "</think>"

    def __init__(self):
        self._buf = ""
        self._in_think = False
        self._strip_ws = False

    def feed(self, chunk: str) -> str:
        self._buf += chunk
        out = []
        while True:
            tag = self.CLOSE if self._in_think else self.OPEN
            i = self._buf.find(tag)
            if i >= 0:
                if not self._in_think:
                    out.append(self._buf[:i])
                self._buf = self._buf[i + len(tag):]
                self._in_think = not self._in_think
                if not self._in_think:
                    self._strip_ws = True
                continue
            keep = _partial_suffix(self._buf, tag)
            if not self._in_think:
                out.append(self._buf[: len(self._buf) - keep])
            self._buf = self._buf[len(self._buf) - keep:]
            break
        return self._emit("".join(out))

    def flush(self) -> str:
        rest = "" if self._in_think else self._buf
        self._buf = ""
        return self._emit(rest)

    def _emit(self, text: str) -> str:
        if self._strip_ws:
            text = text.lstrip()
            if text:
                self._strip_ws = False
        return text


def _partial_suffix(text: str, tag: str) -> int:
    """Length of the longest suffix of text that is a proper prefix of tag."""
    for n in range(min(len(text), len(tag) - 1), 0, -1):
        if text.endswith(tag[:n]):
            return n
    return 0


class LLMError(Exception):
    """The LLM backend failed or could not be reached."""


class LLMKeyError(LLMError):
    """The LLM provider rejected the API key."""


KEY_REJECTED = "the model provider rejected the API key"
RATE_LIMITED = "the model provider's rate limit was reached; try again later"


def _status_error(status: int, detail: str) -> LLMError:
    if status in (401, 403):
        return LLMKeyError(KEY_REJECTED)  # never echo the body: it may quote the key
    if status == 429:
        return LLMError(RATE_LIMITED)
    return LLMError(f"LLM backend returned {status}: {detail}")


class LLMClient:
    def __init__(self, base_url: str, model: str, api_key: str = "",
                 timeout: float = 120.0, transport=None):
        self.model = model
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/") + "/",
            headers=headers,
            timeout=httpx.Timeout(timeout, connect=10.0),
            transport=transport,
        )

    @staticmethod
    def _auth(api_key: str | None) -> dict:
        return {"Authorization": f"Bearer {api_key}"} if api_key else {}

    async def check_key(self, api_key: str) -> bool:
        """True if the provider accepts api_key, False if it rejects it."""
        try:
            r = await self._client.get("models", headers=self._auth(api_key))
        except httpx.HTTPError as e:
            raise LLMError(f"LLM backend unreachable: {e}") from e
        if r.status_code in (401, 403):
            return False
        if r.status_code != 200:
            raise _status_error(r.status_code, r.text[:200])
        return True

    async def stream(self, messages: list[dict], temperature: float = 0.2,
                     json_mode: bool = False, api_key: str | None = None):
        body = {"model": self.model, "messages": messages,
                "stream": True, "temperature": temperature}
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        think = ThinkFilter()
        try:
            async with self._client.stream("POST", "chat/completions", json=body,
                                           headers=self._auth(api_key)) as r:
                if r.status_code != 200:
                    detail = (await r.aread()).decode(errors="replace")[:200]
                    raise _status_error(r.status_code, detail)
                async for line in r.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    choices = json.loads(data).get("choices") or [{}]
                    delta = choices[0].get("delta", {}).get("content")
                    if delta:
                        text = think.feed(delta)
                        if text:
                            yield text
        except httpx.HTTPError as e:
            raise LLMError(f"LLM backend unreachable: {e}") from e
        tail = think.flush()
        if tail:
            yield tail

    async def aclose(self):
        await self._client.aclose()
