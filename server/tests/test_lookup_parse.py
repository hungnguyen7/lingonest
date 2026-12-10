import pytest

from app.lookup import parse_lookup

GOOD = '''{"word": "run", "ipa": "/rʌn/", "in_context": "điều hành",
  "senses": [{"pos": "verb", "meaning": "chạy", "definition": "di chuyển nhanh bằng chân",
              "example": "I run every day.", "example_translation": "Tôi chạy mỗi ngày."}]}'''


def test_parses_valid_json():
    data = parse_lookup(GOOD)
    assert data["word"] == "run"
    assert data["ipa"] == "/rʌn/"
    assert data["in_context"] == "điều hành"
    assert data["senses"][0]["meaning"] == "chạy"


def test_strips_markdown_fences_and_surrounding_text():
    data = parse_lookup("Here you go:\n```json\n" + GOOD + "\n```")
    assert data["word"] == "run"


def test_fills_missing_fields_with_empty_strings():
    data = parse_lookup('{"word": "cat", "senses": [{"meaning": "con mèo"}]}')
    sense = data["senses"][0]
    assert data["ipa"] == "" and data["in_context"] == ""
    assert sense["pos"] == "" and sense["example"] == "" and sense["example_translation"] == ""


def test_keeps_at_most_three_senses_and_drops_empty_ones():
    senses = ",".join('{"meaning": "m%d"}' % i for i in range(5))
    data = parse_lookup('{"word": "x", "senses": [{"meaning": ""}, %s]}' % senses)
    assert [s["meaning"] for s in data["senses"]] == ["m0", "m1", "m2"]


def test_rejects_non_json():
    with pytest.raises(ValueError):
        parse_lookup("I don't know this word")


def test_rejects_json_without_senses():
    with pytest.raises(ValueError):
        parse_lookup('{"word": "x", "senses": []}')
