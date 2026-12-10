// Markdown report for eval results.
import { parseLookup } from "../../extension/lib/prompts.js";

const cell = (t) => t.replaceAll("|", "\\|").replaceAll("\n", "<br>");
const pct = (x) => `${Math.round(x * 100)}%`;

function show(r) {
  const out = r.output;
  if (r.case.mode === "lookup") {
    try {
      const e = parseLookup(out);
      const senses = e.senses.map((s) => (s.pos ? `${s.meaning} (${s.pos})` : s.meaning)).join("; ");
      return cell(e.ipa ? `${e.ipa}<br>` : "") + cell(e.in_context ? `**in context:** ${e.in_context}<br>` : "") + cell(senses);
    } catch { /* show raw */ }
  }
  return out ? cell(out) : "_(empty)_";
}

const groupBy = (items, key) => items.reduce((m, x) => m.set(key(x), [...(m.get(key(x)) || []), x]), new Map());

export function renderMarkdown(results, meta) {
  const lines = ["# LingoNest eval report", ""];
  if (meta) lines.push(...Object.entries(meta).map(([k, v]) => `- ${k}: ${v}`), "");
  lines.push("## Summary", "", "| Model | Passed | Avg first token | Avg total |", "|---|---|---|---|");
  for (const [model, recs] of groupBy(results, (r) => r.model)) {
    const passed = recs.filter((r) => !r.failures.length).length;
    const avg = (k) => (recs.reduce((s, r) => s + r[k], 0) / recs.length).toFixed(2);
    lines.push(`| ${model} | ${passed}/${recs.length} (${pct(passed / recs.length)}) | ${avg("first_token_s")} s | ${avg("total_s")} s |`);
  }
  lines.push("", "## Cases", "");
  for (const [id, recs] of groupBy(results, (r) => r.case.id)) {
    const c = recs[0].case;
    const detail = c.target || c.style || c.tone || "";
    lines.push(`### ${id} · ${c.mode}${detail ? ` · ${detail}` : ""}`);
    if (c.note) lines.push(`_${c.note}_`);
    lines.push("", `**Input:** ${cell(c.text)}`);
    if (c.context) lines.push(`<br>**Context:** ${cell(c.context)}`);
    if (c.expect) lines.push(`<br>**Expect:** \`${JSON.stringify(c.expect)}\``);
    lines.push("", "| Model | Output | Result | Time |", "|---|---|---|---|");
    for (const r of recs) {
      const result = r.failures.length ? `❌ ${cell(r.failures.join("; "))}` : "✅";
      lines.push(`| ${r.model} | ${show(r)} | ${result} | ${r.total_s.toFixed(1)} s |`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
