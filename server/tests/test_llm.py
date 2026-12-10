import asyncio
import json

import httpx
import pytest

from app.llm import LLMClient, LLMError, LLMKeyError


def sse(*deltas):
    lines = [
        "data: " + json.dumps({"choices": [{"delta": {"content": d}}]})
        for d in deltas
    ]
    return ("\n\n".join(lines + ["data: [DONE]"]) + "\n\n").encode()


def collect(client, messages):
    async def go():
        return [c async for c in client.stream(messages)]
    return asyncio.run(go())


def test_stream_yields_deltas_and_sends_openai_request():
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, content=sse("Xin ", "chào"))

    client = LLMClient("http://llm/v1", "qwen3:4b", api_key="k",
                       transport=httpx.MockTransport(handler))
    out = collect(client, [{"role": "user", "content": "Hello"}])

    assert "".join(out) == "Xin chào"
    assert seen["url"] == "http://llm/v1/chat/completions"
    assert seen["auth"] == "Bearer k"
    assert seen["body"]["model"] == "qwen3:4b"
    assert seen["body"]["stream"] is True


def test_stream_strips_think_block():
    transport = httpx.MockTransport(
        lambda r: httpx.Response(200, content=sse("<think>x</think>", "\nHi")))
    client = LLMClient("http://llm/v1", "m", transport=transport)
    assert "".join(collect(client, [])) == "Hi"


def test_stream_raises_llm_error_on_backend_failure():
    transport = httpx.MockTransport(lambda r: httpx.Response(500, text="boom"))
    client = LLMClient("http://llm/v1", "m", transport=transport)
    with pytest.raises(LLMError, match="500"):
        collect(client, [])


def test_stream_sends_requested_temperature():
    seen = {}

    def handler(request):
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, content=sse("x"))

    client = LLMClient("http://llm/v1", "m", transport=httpx.MockTransport(handler))

    async def go():
        return [c async for c in client.stream([], temperature=0.7)]
    asyncio.run(go())
    assert seen["body"]["temperature"] == 0.7


def test_stream_json_mode_sets_response_format():
    seen = {}

    def handler(request):
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, content=sse("{}"))

    client = LLMClient("http://llm/v1", "m", transport=httpx.MockTransport(handler))

    async def go():
        return [c async for c in client.stream([], json_mode=True)]
    asyncio.run(go())
    assert seen["body"]["response_format"] == {"type": "json_object"}


def test_stream_api_key_overrides_default():
    seen = {}

    def handler(request):
        seen["auth"] = request.headers.get("authorization")
        return httpx.Response(200, content=sse("ok"))

    client = LLMClient("http://llm/v1", "m", api_key="server",
                       transport=httpx.MockTransport(handler))

    async def go():
        return [c async for c in client.stream([], api_key="user")]
    assert "".join(asyncio.run(go())) == "ok"
    assert seen["auth"] == "Bearer user"


def test_stream_reports_rejected_key():
    transport = httpx.MockTransport(lambda r: httpx.Response(401, text="bad key gsk_secret"))
    client = LLMClient("http://llm/v1", "m", transport=transport)

    async def go():
        return [c async for c in client.stream([], api_key="gsk_secret")]
    with pytest.raises(LLMKeyError) as e:
        asyncio.run(go())
    assert "gsk_secret" not in str(e.value)


def test_stream_raises_rate_limit_error():
    transport = httpx.MockTransport(lambda r: httpx.Response(429, text="slow down"))
    client = LLMClient("http://llm/v1", "m", transport=transport)
    with pytest.raises(LLMError, match="rate limit"):
        collect(client, [])


def test_check_key():
    seen = {}

    def handler(request):
        seen["path"] = request.url.path
        seen["auth"] = request.headers.get("authorization")
        return httpx.Response(200 if request.headers["authorization"] == "Bearer k" else 401,
                              json={"data": []})

    client = LLMClient("http://llm/v1", "m", transport=httpx.MockTransport(handler))
    assert asyncio.run(client.check_key("k")) is True
    assert (seen["path"], seen["auth"]) == ("/v1/models", "Bearer k")
    assert asyncio.run(client.check_key("bad")) is False
