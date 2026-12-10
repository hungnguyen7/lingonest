#!/usr/bin/env node
// Runs the eval cases against Groq with the extension's own prompts and writes a report.
//
//   node run.mjs                                  # all cases, the extension's model
//   node run.mjs --only correct,rewrite
//   node run.mjs --models openai/gpt-oss-120b,openai/gpt-oss-20b
//
// The Groq key comes from GROQ_API_KEY, or the first gsk_... in GROQ_KEY_FILE
// (default ~/.config/lingonest-demo.key). Results go to results/<timestamp>/.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { buildMessages, resolveTarget, TEMPERATURE } from "../../extension/lib/prompts.js";
import { GROQ_BASE, MODEL, authHeaders, chatBody, createChatStreamParser } from "../../extension/lib/groq.js";
import { checkOutput } from "./checks.mjs";
import { renderMarkdown } from "./report.mjs";

const now = () => performance.now() / 1000;

export function messagesFor(c) {
  const target = ["translate", "lookup"].includes(c.mode) ? resolveTarget(c.text, c.target || "auto") : undefined;
  return buildMessages(c.mode, c.text, { target, tone: c.tone, style: c.style, context: c.context });
}

/** llm.stream(messages, {json}) yields text pieces. */
export async function runCase(llm, c) {
  const start = now();
  let first = null, out = "";
  try {
    for await (const chunk of llm.stream(messagesFor(c), { json: c.mode === "lookup" })) {
      if (first === null) first = now() - start;
      out += chunk;
    }
  } catch (e) {
    const elapsed = now() - start;
    return { case: c, output: out.trim(), failures: [`error: ${e.message}`], first_token_s: first ?? elapsed, total_s: elapsed };
  }
  const total = now() - start;
  return { case: c, output: out.trim(), failures: checkOutput(c, out), first_token_s: first ?? total, total_s: total };
}

export function loadCases(path, only) {
  return readFileSync(path, "utf8").split("\n").map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#")).map((l) => JSON.parse(l))
    .filter((c) => !only || only.has(c.mode));
}

export function groq(model, key) {
  return {
    async *stream(messages, { json = false } = {}) {
      const res = await fetch(`${GROQ_BASE}/chat/completions`, {
        method: "POST", headers: authHeaders(key),
        body: JSON.stringify({ ...chatBody(messages, { temperature: TEMPERATURE, json }), model }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const pieces = [];
      const feed = createChatStreamParser((t) => pieces.push(t));
      for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
        feed(chunk);
        yield* pieces.splice(0);
      }
    },
  };
}

function readKey() {
  if (process.env.GROQ_API_KEY) return process.env.GROQ_API_KEY.trim();
  const file = process.env.GROQ_KEY_FILE || `${homedir()}/.config/lingonest-demo.key`;
  const key = readFileSync(file, "utf8").match(/gsk_[A-Za-z0-9]+/)?.[0];
  if (!key) throw new Error(`no Groq key: set GROQ_API_KEY or put it in ${file}`);
  return key;
}

async function main() {
  const { values } = parseArgs({ options: {
    models: { type: "string", default: MODEL },
    only: { type: "string" },
    cases: { type: "string", default: fileURLToPath(new URL("cases.jsonl", import.meta.url)) },
    out: { type: "string" },
  } });
  const key = readKey();
  const cases = loadCases(values.cases, values.only ? new Set(values.only.split(",")) : null);
  const models = values.models.split(",").map((m) => m.trim()).filter(Boolean);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const outDir = values.out || fileURLToPath(new URL(`results/${stamp}`, import.meta.url));
  mkdirSync(outDir, { recursive: true });

  const results = [];
  for (const model of models) {
    console.log(`\n== ${model}`);
    const llm = groq(model, key);
    for (const c of cases) {
      const rec = { ...(await runCase(llm, c)), model };
      results.push(rec);
      console.log(`  ${rec.failures.length ? "FAIL" : "ok  "} ${c.id.padEnd(16)} ${rec.total_s.toFixed(1).padStart(5)}s  ${rec.failures.join("; ")}`);
    }
  }
  const meta = { date: new Date().toISOString().slice(0, 19), backend: GROQ_BASE, cases: cases.length };
  writeFileSync(`${outDir}/results.json`, JSON.stringify({ meta, results }, null, 2));
  writeFileSync(`${outDir}/report.md`, renderMarkdown(results, meta));
  console.log(`\nReport: ${outDir}/report.md`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
