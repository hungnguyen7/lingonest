"""Run the eval cases against one or more models and write a report.

    python -m eval.run --models qwen3:4b-instruct,gemma3:4b
    python -m eval.run --models qwen3:4b-instruct --only correct,rewrite

Talks to the LLM backend directly with the server's own prompts, so several
models can be compared without restarting the server.
"""
import argparse
import asyncio
import json
import os
import time
from datetime import datetime
from pathlib import Path

from app.llm import LLMClient
from app.prompts import build_messages, resolve_target

from .checks import check_output
from .report import render_markdown

HERE = Path(__file__).parent


async def run_case(llm, case: dict, no_think: bool) -> dict:
    mode, text = case["mode"], case["text"]
    target = None
    if mode in ("translate", "lookup"):
        target = resolve_target(text, case.get("target", "auto"))
    messages = build_messages(mode, text, target, no_think,
                              tone=case.get("tone"), context=case.get("context"),
                              style=case.get("style"))
    start = time.perf_counter()
    first, out = None, ""
    try:
        async for chunk in llm.stream(messages, 0.2, json_mode=mode == "lookup"):
            if first is None:
                first = time.perf_counter() - start
            out += chunk
    except Exception as e:  # report and keep going
        elapsed = time.perf_counter() - start
        return {"case": case, "output": out.strip(), "failures": [f"error: {e}"],
                "first_token_s": first or elapsed, "total_s": elapsed}
    total = time.perf_counter() - start
    return {"case": case, "output": out.strip(), "failures": check_output(case, out),
            "first_token_s": first if first is not None else total, "total_s": total}


def resolve_no_think(choice: str | None, env) -> bool:
    """--no-think on/off wins; otherwise use the server's LLM_NO_THINK (default off)."""
    if choice:
        return choice == "on"
    return env.get("LLM_NO_THINK", "false").strip().lower() in {"1", "true", "yes", "on"}


def load_cases(path: Path, only: set[str] | None) -> list[dict]:
    cases = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#"):
            case = json.loads(line)
            if not only or case["mode"] in only:
                cases.append(case)
    return cases


async def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--models", default=os.environ.get("LLM_MODEL", "qwen3:4b-instruct"),
                   help="comma-separated model names")
    p.add_argument("--base-url", default=os.environ.get("LLM_BASE_URL", "http://localhost:11434/v1"))
    p.add_argument("--api-key", default=os.environ.get("LLM_API_KEY", ""))
    p.add_argument("--cases", type=Path, default=HERE / "cases.jsonl")
    p.add_argument("--only", help="comma-separated modes, e.g. translate,correct")
    p.add_argument("--no-think", choices=["on", "off"],
                   help="append /no_think (default: the server's LLM_NO_THINK setting)")
    p.add_argument("--out", type=Path, help="output folder (default eval/results/<timestamp>)")
    args = p.parse_args()

    cases = load_cases(args.cases, set(args.only.split(",")) if args.only else None)
    models = [m.strip() for m in args.models.split(",") if m.strip()]
    out_dir = args.out or HERE / "results" / datetime.now().strftime("%Y%m%d-%H%M%S")
    out_dir.mkdir(parents=True, exist_ok=True)

    no_think = resolve_no_think(args.no_think, os.environ)
    results = []
    for model in models:
        llm = LLMClient(args.base_url, model, args.api_key, timeout=300)
        print(f"\n== {model} (warming up…)")
        await run_case(llm, {"id": "warmup", "mode": "correct", "text": "Hi."}, no_think)
        for case in cases:
            rec = await run_case(llm, case, no_think)
            rec["model"] = model
            results.append(rec)
            mark = "ok  " if not rec["failures"] else "FAIL"
            print(f"  {mark} {case['id']:<16} {rec['total_s']:5.1f}s  {'; '.join(rec['failures'])}")
        await llm.aclose()

    meta = {"date": datetime.now().isoformat(timespec="seconds"), "backend": args.base_url,
            "cases": len(cases)}
    (out_dir / "results.json").write_text(
        json.dumps({"meta": meta, "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "report.md").write_text(render_markdown(results, meta), encoding="utf-8")
    print(f"\nReport: {out_dir / 'report.md'}")


if __name__ == "__main__":
    asyncio.run(main())
