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
