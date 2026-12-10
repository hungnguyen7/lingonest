# Eval

Runs a fixed set of cases through LingoNest's prompts (`extension/lib/prompts.js`) on Groq,
checks each answer automatically and writes a Markdown report. Run it after changing a prompt.

```bash
cd tools/eval
GROQ_API_KEY=gsk_... node run.mjs                 # every case, the extension's model
node run.mjs --only correct,rewrite               # some modes
node run.mjs --models openai/gpt-oss-120b,openai/gpt-oss-20b   # compare models
npm test                                          # the checks' own tests
```

Without `GROQ_API_KEY` the key is read from `GROQ_KEY_FILE` (default
`~/.config/lingonest-demo.key`). Reports go to `results/<timestamp>/report.md` (not committed).

`cases.jsonl` holds one case per line: `id`, `mode` (translate, correct, rewrite, lookup), `text`,
and optionally `target`, `tone`, `style`, `context`, `note` and `expect` (`lang`, `contains`,
`contains_any`, `not_contains`, `unchanged`, `max_ratio`, `in_context_any`).
