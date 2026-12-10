from app.prompts import build_messages, detect_lang, resolve_target


def test_detect_lang_vietnamese_by_diacritics():
    assert detect_lang("Tôi muốn dịch câu này") == "vi"


def test_detect_lang_defaults_to_english():
    assert detect_lang("I want to translate this") == "en"


def test_resolve_target_auto_flips_vi_to_en():
    assert resolve_target("Xin chào bạn", "auto") == "en"


def test_resolve_target_auto_flips_en_to_vi():
    assert resolve_target("Hello friend", "auto") == "vi"


def test_resolve_target_explicit_is_kept():
    assert resolve_target("Hello friend", "en") == "en"


def test_translate_messages_name_target_language_and_carry_text():
    msgs = build_messages("translate", "Hello", target="vi", no_think=False)
    assert msgs[0]["role"] == "system"
    assert "Vietnamese" in msgs[0]["content"]
    assert msgs[-1] == {"role": "user", "content": "Hello"}


def test_correct_messages_ask_to_keep_style():
    msgs = build_messages("correct", "he go to school", target=None, no_think=False)
    assert "grammar" in msgs[0]["content"].lower()
    assert "style" in msgs[0]["content"].lower()
    assert msgs[-1]["content"] == "he go to school"


def test_no_think_appends_switch_to_user_message():
    msgs = build_messages("correct", "he go", target=None, no_think=True)
    assert msgs[-1]["content"] == "he go /no_think"


def test_explain_messages_use_target_language_and_include_both_texts():
    msgs = build_messages("explain", "he go", target="vi", no_think=False,
                          corrected="He goes.")
    assert "Vietnamese" in msgs[0]["content"]
    assert "he go" in msgs[-1]["content"]
    assert "He goes." in msgs[-1]["content"]


def test_rewrite_messages_describe_tone_and_keep_language():
    msgs = build_messages("rewrite", "pls send file", target=None, no_think=False, tone="formal")
    system = msgs[0]["content"].lower()
    assert "formal" in system
    assert "same language" in system
    assert msgs[-1]["content"] == "pls send file"


def test_rewrite_rejects_unknown_tone():
    import pytest
    with pytest.raises(ValueError, match="tone"):
        build_messages("rewrite", "x", target=None, no_think=False, tone="angry")


def test_lookup_messages_ask_for_json_in_target_language_with_context():
    msgs = build_messages("lookup", "run", target="vi", no_think=False,
                          context="She runs a small company.")
    assert "JSON" in msgs[0]["content"]
    assert "Vietnamese" in msgs[0]["content"]
    assert "Word: run" in msgs[-1]["content"]
    assert "She runs a small company." in msgs[-1]["content"]


def test_lookup_messages_without_context():
    msgs = build_messages("lookup", "run", target="vi", no_think=False)
    assert "Context" not in msgs[-1]["content"]


def test_rewrite_with_style_uses_it_and_keeps_rules():
    msgs = build_messages("rewrite", "pls send file", target=None, no_think=False,
                          tone="formal", style="basic words,\nprecise IT terms")
    system = msgs[0]["content"]
    assert "basic words,\nprecise IT terms" in system
    assert "formal" not in system.lower()
    assert "same language" in system.lower()
    assert msgs[-1]["content"] == "pls send file"
