import json

import pytest
from fastapi.testclient import TestClient

from app.config import Settings, load_settings
from app.llm import LLMError
from app.main import create_app

TOKEN = "secret"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


class FakeLLM:
    model = "fake-model"

    def __init__(self, chunks=("Xin ", "chào"), fail=False):
        self.chunks = chunks
        self.fail = fail
        self.calls = []
        self.temperatures = []

    async def stream(self, messages, temperature=0.2, json_mode=False):
        self.calls.append(messages)
        self.temperatures.append(temperature)
        self.json_modes = getattr(self, "json_modes", []) + [json_mode]
        if self.fail:
            raise LLMError("backend down")
        for c in self.chunks:
            yield c


def make(llm=None, **overrides):
    settings = Settings(api_token=TOKEN, **overrides)
    llm = llm or FakeLLM()
    return TestClient(create_app(settings, llm)), llm


def events(resp):
    return [json.loads(line[6:]) for line in resp.text.splitlines()
            if line.startswith("data: ")]


def test_health_needs_no_auth():
    client, _ = make()
    assert client.get("/health").json() == {"status": "ok"}


def test_rejects_missing_token():
    client, _ = make()
    assert client.post("/v1/translate", json={"text": "hi"}).status_code == 401


def test_rejects_wrong_token():
    client, _ = make()
    r = client.post("/v1/translate", json={"text": "hi"},
                    headers={"Authorization": "Bearer nope"})
    assert r.status_code == 401


def test_info_reports_model_and_features():
    client, _ = make()
    info = client.get("/v1/info", headers=AUTH).json()
    assert info["model"] == "fake-model"
    assert set(info["modes"]) == {"translate", "correct", "explain", "rewrite", "lookup"}
    assert info["tones"] == ["formal", "casual", "friendly", "polite",
                             "concise", "confident", "simple", "academic"]
    assert info["max_input_chars"] == 5000


def test_translate_non_stream_returns_result_and_auto_target():
    client, llm = make()
    r = client.post("/v1/translate", headers=AUTH,
                    json={"text": "Hello", "stream": False})
    assert r.json() == {"result": "Xin chào", "target": "vi"}
    assert "Vietnamese" in llm.calls[0][0]["content"]


def test_translate_stream_emits_meta_deltas_done():
    client, _ = make()
    r = client.post("/v1/translate", headers=AUTH, json={"text": "Hello"})
    assert r.headers["content-type"].startswith("text/event-stream")
    assert events(r) == [
        {"type": "meta", "target": "vi"},
        {"type": "delta", "text": "Xin "},
        {"type": "delta", "text": "chào"},
        {"type": "done"},
    ]


def test_correct_non_stream():
    client, llm = make(FakeLLM(chunks=("He goes.",)))
    r = client.post("/v1/correct", headers=AUTH,
                    json={"text": "He go.", "stream": False})
    assert r.json() == {"result": "He goes."}
    assert llm.calls[0][-1]["content"].startswith("He go.")


def test_rejects_empty_text():
    client, _ = make()
    r = client.post("/v1/correct", headers=AUTH, json={"text": "   "})
    assert r.status_code == 422


def test_rejects_text_over_limit():
    client, _ = make(max_input_chars=10)
    r = client.post("/v1/correct", headers=AUTH, json={"text": "x" * 11})
    assert r.status_code == 413


def test_rejects_unknown_target_language():
    client, _ = make()
    r = client.post("/v1/translate", headers=AUTH, json={"text": "hi", "target": "fr"})
    assert r.status_code == 422


def test_backend_failure_non_stream_is_502():
    client, _ = make(FakeLLM(fail=True))
    r = client.post("/v1/correct", headers=AUTH, json={"text": "x", "stream": False})
    assert r.status_code == 502


def test_backend_failure_stream_emits_error_event():
    client, _ = make(FakeLLM(fail=True))
    r = client.post("/v1/correct", headers=AUTH, json={"text": "x"})
    assert events(r)[-1] == {"type": "error", "message": "backend down"}


def test_load_settings_requires_token():
    with pytest.raises(ValueError, match="API_TOKEN"):
        load_settings({})


def test_load_settings_reads_env():
    s = load_settings({"API_TOKEN": "t", "LLM_MODEL": "gemma3:4b",
                       "LLM_NO_THINK": "false", "MAX_INPUT_CHARS": "100"})
    assert (s.api_token, s.llm_model, s.llm_no_think, s.max_input_chars) == \
        ("t", "gemma3:4b", False, 100)


def test_default_request_uses_low_temperature():
    client, llm = make()
    client.post("/v1/correct", headers=AUTH, json={"text": "x", "stream": False})
    assert llm.temperatures == [0.2]


def test_retry_uses_higher_temperature():
    client, llm = make()
    client.post("/v1/translate", headers=AUTH,
                json={"text": "x", "stream": False, "retry": True})
    assert llm.temperatures == [0.7]


def test_explain_streams_and_defaults_to_vietnamese():
    client, llm = make(FakeLLM(chunks=("- go → goes",)))
    r = client.post("/v1/explain", headers=AUTH,
                    json={"text": "he go", "corrected": "He goes."})
    assert events(r) == [{"type": "delta", "text": "- go → goes"}, {"type": "done"}]
    assert "Vietnamese" in llm.calls[0][0]["content"]


def test_explain_in_english_when_asked():
    client, llm = make()
    client.post("/v1/explain", headers=AUTH,
                json={"text": "he go", "corrected": "He goes.", "lang": "en", "stream": False})
    assert "English" in llm.calls[0][0]["content"]


def test_explain_requires_corrected_text():
    client, _ = make()
    r = client.post("/v1/explain", headers=AUTH, json={"text": "he go"})
    assert r.status_code == 422


def test_explain_checks_length_of_corrected_text():
    client, _ = make(max_input_chars=10)
    r = client.post("/v1/explain", headers=AUTH,
                    json={"text": "short", "corrected": "x" * 11})
    assert r.status_code == 413


LOOKUP_JSON = ('{"word": "run", "ipa": "/rʌn/", "in_context": "điều hành", "senses": '
               '[{"pos": "verb", "meaning": "chạy"}]}')


def test_rewrite_streams_with_tone():
    client, llm = make(FakeLLM(chunks=("Could you send the file?",)))
    r = client.post("/v1/rewrite", headers=AUTH, json={"text": "send file", "tone": "polite"})
    assert events(r)[-2:] == [{"type": "delta", "text": "Could you send the file?"}, {"type": "done"}]
    assert "polite" in llm.calls[0][0]["content"].lower()


def test_rewrite_rejects_unknown_tone():
    client, _ = make()
    r = client.post("/v1/rewrite", headers=AUTH, json={"text": "x", "tone": "angry"})
    assert r.status_code == 422


def test_rewrite_stream_reports_tone_in_meta():
    client, _ = make()
    r = client.post("/v1/rewrite", headers=AUTH, json={"text": "x", "tone": "concise"})
    assert events(r)[0] == {"type": "meta", "tone": "concise"}


def test_lookup_returns_parsed_entry_with_meaning_language():
    client, llm = make(FakeLLM(chunks=(LOOKUP_JSON,)))
    r = client.post("/v1/lookup", headers=AUTH,
                    json={"word": "run", "context": "She runs a company."})
    assert r.status_code == 200
    body = r.json()
    assert body["word"] == "run" and body["lang"] == "vi"
    assert body["senses"][0]["meaning"] == "chạy"
    assert llm.json_modes == [True]
    assert "She runs a company." in llm.calls[0][-1]["content"]


def test_lookup_vietnamese_word_is_explained_in_english():
    client, llm = make(FakeLLM(chunks=(LOOKUP_JSON,)))
    body = client.post("/v1/lookup", headers=AUTH, json={"word": "chạy"}).json()
    assert body["lang"] == "en"
    assert "English" in llm.calls[0][0]["content"]


def test_lookup_retries_once_on_invalid_json_then_502():
    llm = FakeLLM(chunks=("not json",))
    client, _ = make(llm)
    r = client.post("/v1/lookup", headers=AUTH, json={"word": "run"})
    assert r.status_code == 502
    assert len(llm.calls) == 2


def test_lookup_rejects_long_word():
    client, _ = make()
    r = client.post("/v1/lookup", headers=AUTH, json={"word": "x" * 65})
    assert r.status_code == 422


def test_lookup_truncates_long_context():
    client, llm = make(FakeLLM(chunks=(LOOKUP_JSON,)))
    client.post("/v1/lookup", headers=AUTH, json={"word": "run", "context": "y" * 5000})
    assert "y" * 1001 not in llm.calls[0][-1]["content"]


@pytest.mark.parametrize("tone", ["friendly", "confident", "simple", "academic"])
def test_rewrite_accepts_every_preset_tone(tone):
    client, _ = make()
    r = client.post("/v1/rewrite", headers=AUTH, json={"text": "x", "tone": tone, "stream": False})
    assert r.status_code == 200


def test_load_settings_defaults_to_non_thinking_model():
    # The qwen3:4b tag is the thinking-only 2507 model and ignores /no_think.
    s = load_settings({"API_TOKEN": "t"})
    assert (s.llm_model, s.llm_no_think) == ("qwen3:4b-instruct", False)


def test_rewrite_with_style_streams_without_meta():
    client, llm = make()
    r = client.post("/v1/rewrite", headers=AUTH, json={"text": "x", "style": "short sentences"})
    assert r.status_code == 200
    assert all(e["type"] != "meta" for e in events(r))
    assert "short sentences" in llm.calls[0][0]["content"]


def test_rewrite_style_too_long_is_422():
    client, _ = make()
    r = client.post("/v1/rewrite", headers=AUTH, json={"text": "x", "style": "a" * 301})
    assert r.status_code == 422


def test_rewrite_style_counts_characters_not_bytes():
    client, _ = make()
    r = client.post("/v1/rewrite", headers=AUTH,
                    json={"text": "x", "style": "ệ" * 300, "stream": False})
    assert r.status_code == 200


def test_rewrite_blank_style_is_422():
    client, _ = make()
    r = client.post("/v1/rewrite", headers=AUTH, json={"text": "x", "style": " \n ", "tone": "polite"})
    assert r.status_code == 422


def test_rewrite_without_style_uses_tone():
    client, llm = make()
    client.post("/v1/rewrite", headers=AUTH, json={"text": "x", "style": None, "tone": "polite", "stream": False})
    assert "polite" in llm.calls[0][0]["content"].lower()


def test_info_reports_max_style_chars():
    client, _ = make()
    assert client.get("/v1/info", headers=AUTH).json()["max_style_chars"] == 300
