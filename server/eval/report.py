"""Markdown report for eval results."""
import json
from collections import defaultdict

from app.lookup import parse_lookup


def _cell(text: str) -> str:
    return text.replace("|", "\\|").replace("\n", "<br>")


def _show(record: dict) -> str:
    out = record["output"]
    if record["case"]["mode"] == "lookup":
        try:
            e = parse_lookup(out)
            senses = "; ".join(f"{s['meaning']} ({s['pos']})" if s["pos"] else s["meaning"]
                               for s in e["senses"])
            ctx = f"**in context:** {e['in_context']}<br>" if e["in_context"] else ""
            ipa = f"{e['ipa']}<br>" if e["ipa"] else ""
            return _cell(ipa) + _cell(ctx) + _cell(senses)
        except ValueError:
            pass
    return _cell(out) if out else "_(empty)_"


def render_markdown(results: list[dict], meta: dict | None = None) -> str:
    lines = ["# LingoNest eval report", ""]
    if meta:
        lines += [f"- {k}: {v}" for k, v in meta.items()] + [""]

    by_model = defaultdict(list)
    for r in results:
        by_model[r["model"]].append(r)
    lines += ["## Summary", "", "| Model | Passed | Avg first token | Avg total |", "|---|---|---|---|"]
    for model, recs in by_model.items():
        passed = sum(1 for r in recs if not r["failures"])
        first = sum(r["first_token_s"] for r in recs) / len(recs)
        total = sum(r["total_s"] for r in recs) / len(recs)
        lines.append(f"| {model} | {passed}/{len(recs)} ({passed / len(recs):.0%}) "
                     f"| {first:.2f} s | {total:.2f} s |")

    lines += ["", "## Cases", ""]
    by_case = defaultdict(list)
    for r in results:
        by_case[r["case"]["id"]].append(r)
    for case_id, recs in by_case.items():
        case = recs[0]["case"]
        detail = case.get("target") or case.get("style") or case.get("tone") or ""
        lines.append(f"### {case_id} · {case['mode']}{' · ' + detail if detail else ''}")
        if case.get("note"):
            lines.append(f"_{case['note']}_")
        lines.append("")
        lines.append(f"**Input:** {_cell(case['text'])}")
        if case.get("context"):
            lines.append(f"<br>**Context:** {_cell(case['context'])}")
        if case.get("expect"):
            lines.append(f"<br>**Expect:** `{json.dumps(case['expect'], ensure_ascii=False)}`")
        lines += ["", "| Model | Output | Result | Time |", "|---|---|---|---|"]
        for r in recs:
            result = "✅" if not r["failures"] else "❌ " + _cell("; ".join(r["failures"]))
            lines.append(f"| {r['model']} | {_show(r)} | {result} | {r['total_s']:.1f} s |")
        lines.append("")
    return "\n".join(lines)
