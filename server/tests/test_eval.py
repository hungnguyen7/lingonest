import asyncio

from eval.checks import check_output, has_cjk
from eval.report import render_markdown
from eval.run import run_case


def test_has_cjk_detects_chinese_characters():
    assert has_cjk("Xin chào 你好")
    assert not has_cjk("Xin chào bạn")


def test_translate_defaults_to_checking_target_language():
    case = {"mode": "translate", "text": "Hello", "target": "auto"}
    assert check_output(case, "Xin chào bạn") == []
    assert check_output(case, "Hello there") == ["expected Vietnamese output"]


def test_flags_chinese_characters():
    case = {"mode": "translate", "text": "Hello", "target": "vi"}
    assert "contains Chinese characters" in check_output(case, "Xin chào 你好")


def test_flags_empty_output():
    assert check_output({"mode": "correct", "text": "x"}, "  ") == ["empty output"]


def test_contains_and_not_contains_are_case_insensitive():
    case = {"mode": "correct", "text": "he go",
            "expect": {"contains": ["He goes"], "not_contains": ["went"]}}
    assert check_output(case, "he goes.") == []
    assert check_output(case, "He went.") == ['missing "He goes"', 'should not contain "went"']


def test_contains_any():
    case = {"mode": "translate", "text": "deadline", "target": "vi",
            "expect": {"contains_any": ["hạn chót", "thời hạn"]}}
    assert check_output(case, "Thời hạn là thứ Sáu") == []
    assert check_output(case, "Ngày cuối") == ['none of "hạn chót", "thời hạn"']


def test_unchanged_requires_same_text_ignoring_whitespace():
    case = {"mode": "correct", "text": "This is fine.", "expect": {"unchanged": True}}
    assert check_output(case, " This is fine.\n") == []
    assert check_output(case, "This is fine!") == ["should be unchanged"]


def test_max_ratio_limits_length():
    case = {"mode": "rewrite", "tone": "concise", "text": "x" * 100, "expect": {"max_ratio": 0.8}}
    assert check_output(case, "y" * 80) == []
    assert check_output(case, "y" * 90) == ["too long: 90% of input (max 80%)"]


def test_rewrite_keeps_input_language():
    case = {"mode": "rewrite", "tone": "formal", "text": "pls send file"}
    assert check_output(case, "Vui lòng gửi tệp") == ["expected English output"]


def test_lookup_requires_valid_entry():
    case = {"mode": "lookup", "text": "run"}
    assert check_output(case, "nope") == ["invalid lookup JSON"]


def test_lookup_checks_in_context_meaning():
    case = {"mode": "lookup", "text": "run", "context": "She runs a company.",
            "expect": {"in_context_any": ["điều hành", "quản lý"]}}
    ok = '{"word":"run","in_context":"điều hành","senses":[{"meaning":"chạy"}]}'
    bad = '{"word":"run","in_context":"chạy bộ","senses":[{"meaning":"chạy"}]}'
    assert check_output(case, ok) == []
    assert check_output(case, bad) == ['in_context has none of "điều hành", "quản lý"']


class FakeLLM:
    def __init__(self, chunks):
        self.chunks = chunks
        self.calls = []

    async def stream(self, messages, temperature=0.2, json_mode=False):
        self.calls.append((messages, json_mode))
        for c in self.chunks:
            yield c


def test_run_case_records_output_timing_and_failures():
    llm = FakeLLM(["Xin ", "chào"])
    case = {"id": "t1", "mode": "translate", "text": "Hello", "target": "auto"}
    rec = asyncio.run(run_case(llm, case, no_think=False))
    assert rec["output"] == "Xin chào"
    assert rec["failures"] == []
    assert rec["total_s"] >= rec["first_token_s"] >= 0
    assert "Vietnamese" in llm.calls[0][0][0]["content"]


def test_run_case_uses_json_mode_for_lookup():
    llm = FakeLLM(['{"word":"run","senses":[{"meaning":"chạy"}]}'])
    rec = asyncio.run(run_case(llm, {"id": "l1", "mode": "lookup", "text": "run"}, no_think=False))
    assert llm.calls[0][1] is True
    assert rec["failures"] == []


def test_run_case_records_backend_errors():
    class Broken:
        async def stream(self, *a, **k):
            raise RuntimeError("boom")
            yield  # pragma: no cover

    rec = asyncio.run(run_case(Broken(), {"id": "x", "mode": "correct", "text": "a"}, no_think=False))
    assert rec["failures"] == ["error: boom"]


def test_report_has_summary_per_model_and_case_sections():
    results = [
        {"model": "m1", "case": {"id": "c1", "mode": "correct", "text": "he go"},
         "output": "He goes.", "failures": [], "first_token_s": 0.1, "total_s": 0.5},
        {"model": "m2", "case": {"id": "c1", "mode": "correct", "text": "he go"},
         "output": "He went.", "failures": ["missing \"goes\""], "first_token_s": 0.2, "total_s": 1.0},
    ]
    md = render_markdown(results)
    assert "| m1 | 1/1 (100%) |" in md
    assert "| m2 | 0/1 (0%) |" in md
    assert "### c1" in md
    assert "He went." in md
    assert 'missing "goes"' in md


def test_no_think_follows_server_setting_unless_overridden():
    from eval.run import resolve_no_think
    assert resolve_no_think(None, {}) is False
    assert resolve_no_think(None, {"LLM_NO_THINK": "true"}) is True
    assert resolve_no_think("on", {}) is True
    assert resolve_no_think("off", {"LLM_NO_THINK": "true"}) is False


def test_run_case_passes_style_to_prompt():
    llm = FakeLLM(["ok"])
    case = {"id": "s", "mode": "rewrite", "style": "use IT terms", "text": "x"}
    asyncio.run(run_case(llm, case, no_think=False))
    assert "use IT terms" in llm.calls[0][0][0]["content"]


def test_report_shows_style_of_case():
    from eval.report import render_markdown
    rec = {"case": {"id": "s", "mode": "rewrite", "style": "use IT terms", "text": "x"},
           "model": "m", "output": "y", "failures": [], "first_token_s": 0.1, "total_s": 0.2}
    assert "### s · rewrite · use IT terms" in render_markdown([rec], {"date": "d", "backend": "b", "cases": 1})
