"""Automatic checks for eval outputs. Each returns human-readable failures."""
import re

from app.lookup import parse_lookup
from app.prompts import LANGUAGES, detect_lang, resolve_target

_CJK = re.compile(r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]")


def has_cjk(text: str) -> bool:
    return bool(_CJK.search(text))


def _norm(s: str) -> str:
    return " ".join(s.split())


def _quoted(items) -> str:
    return ", ".join(f'"{i}"' for i in items)


def expected_lang(case: dict) -> str | None:
    mode, text = case["mode"], case["text"]
    if "lang" in case.get("expect", {}):
        return case["expect"]["lang"]
    if mode == "translate":
        return resolve_target(text, case.get("target", "auto"))
    if mode == "rewrite":
        return detect_lang(text)
    return None


def check_output(case: dict, output: str) -> list[str]:
    out = output.strip()
    if not out:
        return ["empty output"]
    expect = case.get("expect", {})
    failures = []

    if case["mode"] == "lookup":
        try:
            entry = parse_lookup(out)
        except ValueError:
            return ["invalid lookup JSON"]
        want = expect.get("in_context_any")
        if want and not any(w.lower() in entry["in_context"].lower() for w in want):
            failures.append(f"in_context has none of {_quoted(want)}")
        return failures

    if has_cjk(out):
        failures.append("contains Chinese characters")
    lang = expected_lang(case)
    if lang and detect_lang(out) != lang:
        failures.append(f"expected {LANGUAGES[lang]} output")

    low = out.lower()
    for w in expect.get("contains", []):
        if w.lower() not in low:
            failures.append(f'missing "{w}"')
    any_of = expect.get("contains_any")
    if any_of and not any(w.lower() in low for w in any_of):
        failures.append(f"none of {_quoted(any_of)}")
    for w in expect.get("not_contains", []):
        if w.lower() in low:
            failures.append(f'should not contain "{w}"')
    if expect.get("unchanged") and _norm(out) != _norm(case["text"]):
        failures.append("should be unchanged")
    if "max_ratio" in expect:
        ratio = len(out) / max(1, len(case["text"].strip()))
        if ratio > expect["max_ratio"]:
            failures.append(f"too long: {ratio:.0%} of input (max {expect['max_ratio']:.0%})")
    return failures
