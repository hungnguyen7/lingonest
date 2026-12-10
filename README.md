# LingoNest

Self-hosted translation & English grammar correction — a DeepL-style browser extension backed by a self-hosted LLM. The server can run anywhere — a home server, a VPS, or a cloud GPU box.

## Architecture

```
Browser Extension (Chrome/Firefox, MV3)
   │  select text → popup / context menu / shortcut
   ▼
HTTPS + token (Tailscale / Cloudflare Tunnel)
   ▼
LingoNest server (any host): API wrapper → LLM backend
   ▼
LLM backend (OpenAI-compatible): Ollama / llama.cpp / vLLM / cloud API
```

## Design principles: deploy anywhere

The server must not assume where it runs or where the model lives.

- **Extension:** server URL and API token are set in the Options page and never hardcoded. Host permission is requested at runtime for the configured origin (`optional_host_permissions`).
- **Server:** all config comes from env vars (`PORT`, `API_TOKEN`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`). It talks to the LLM through an **OpenAI-compatible API**, so swapping Ollama for vLLM or a cloud provider is a config change.
- **Server and LLM can be split:** e.g. the API on a VPS, the model on a home GPU box over Tailscale.
- **Auth always on:** require a bearer token even on a LAN, since the server may later be exposed publicly. TLS is terminated by a reverse proxy (Caddy / Cloudflare Tunnel).
- **Portable:** ship as a Docker image plus `docker-compose.yml` (optionally bundling Ollama).
- **Discoverable:** `GET /health` and `GET /v1/info` (version, models, features) let the extension verify the connection.

## Structure

```
lingonest/
├── extension/   # Browser extension (Manifest V3)
└── server/      # API wrapper around an OpenAI-compatible LLM backend
```

## Features

- Translate EN ↔ VI (direction detected automatically, ⇄ to flip it)
- Fix English grammar, shown as a word-level diff, with an on-demand **Explain** (Vietnamese or English)
- **Rewrite** in a preset tone: Formal, Casual, Friendly, Polite, Concise, Confident, Simple, Academic
- **Dictionary lookup** for single words: IPA, meaning *in the context of the sentence*, up to 3 senses with bilingual examples, pronunciation (browser text-to-speech). Selecting one word and choosing Translate shows the dictionary card automatically
- **Selection icon**: select text on any page and a small LingoNest button appears; one click opens the translation (or the dictionary card for a single word). Tabs at the top of the panel switch to Grammar or Rewrite on the same text. On by default; turn it off or hide it per site in Settings, or with the small × that appears when hovering the icon
- **In-place translate / fix**: select text in any input or editor (Slack, Gmail, …) and press `Alt+Shift+R` to translate it or `Alt+Shift+F` to fix its grammar; the selection is replaced without opening the panel (`Ctrl+Z` undoes). If you keep typing while it works, nothing is overwritten and the result is offered to copy instead
- **Retry** for a different wording
- Replace the selection in place (inputs, textareas, Gmail/Slack-style editors)
- DeepL-style **popup** (click the toolbar icon): type or paste text, `Ctrl+Enter` to run
- **History** of the last 50 requests, stored only in the browser (can be turned off)
- Streaming responses
- Right-click menu (LingoNest → Translate / Look up / Fix grammar / Rewrite ▸ tone) and shortcuts: `Alt+Shift+T` translate (a single word opens the dictionary), `Alt+Shift+G` fix grammar, `Alt+Shift+R` translate & replace, `Alt+Shift+F` fix & replace. Chrome allows four default shortcuts; "Look up" can be given one at `chrome://extensions/shortcuts`

Planned: glossary, vocabulary notebook, Firefox.

## Server setup (home server, Docker)

```bash
git clone git@github.com:hungnguyen7/lingonest.git
cd lingonest/server
cp .env.example .env
sed -i "s/^API_TOKEN=.*/API_TOKEN=$(openssl rand -hex 32)/" .env

docker compose up -d --build                      # CPU
# docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build   # NVIDIA GPU

docker compose exec ollama ollama pull qwen3:4b-instruct   # once, ~2.5 GB
curl http://127.0.0.1:8080/health                 # {"status":"ok"}
```

Quick test (use the token from `.env`):

```bash
TOKEN=$(grep ^API_TOKEN .env | cut -d= -f2)
curl -s http://127.0.0.1:8080/v1/correct -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"text":"he go to school yesterday","stream":false}'
```

To try another model: `docker compose exec ollama ollama pull gemma3:4b`, set `LLM_MODEL=gemma3:4b` in `.env`, then `docker compose up -d`.

Use a non-thinking model. On CPU a thinking model spends minutes reasoning before every answer: the `qwen3:4b` tag is the thinking-only Qwen3-4B-Thinking-2507 and ignores `/no_think`, so pick `qwen3:4b-instruct`. `LLM_NO_THINK=true` appends `/no_think` to prompts, for hybrid models that still honour it.

### Expose through Cloudflare Tunnel

In Cloudflare Zero Trust → Networks → Tunnels → your tunnel → **Public Hostname**, add:

| Field | Value |
|---|---|
| Hostname | `lingonest.<your-domain>` |
| Service | `http://localhost:8080` |

If `cloudflared` itself runs in Docker (not on the host), `localhost` is the cloudflared container: attach it to the compose network (`server_default`) and use `http://lingonest:8080` instead.

Or run a locally managed tunnel next to the server, on a host where `cloudflared tunnel login` was done:

```bash
cloudflared tunnel create lingonest                 # writes ~/.cloudflared/<id>.json
mkdir -p data/cloudflared && mv ~/.cloudflared/<id>.json data/cloudflared/creds.json && chmod 600 data/cloudflared/creds.json
cloudflared tunnel route dns lingonest lingonest.<your-domain>
echo "TUNNEL_ID=<id>" >> .env                       # plus HOST_UID/HOST_GID if your uid is not 1000
docker compose -f docker-compose.yml -f docker-compose.tunnel.yml up -d
```

Optional extra layer: protect the hostname with a Cloudflare Access application using a **Service Auth** policy, create a service token, and enter its Client ID / Secret in the extension settings.

### Running elsewhere

The server only needs the env vars in `.env.example`. To use a model on another machine or a cloud API, point `LLM_BASE_URL` at any OpenAI-compatible endpoint (and set `LLM_API_KEY` if needed); the bundled `ollama` service can then be removed.

## Extension setup (Chrome / Edge / Brave)

1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select the `extension/` folder.
3. The settings page opens: enter the server URL (`https://lingonest.<your-domain>`) and the API token, then **Save & test connection**.

### Permissions

The selection icon needs to run on every page, so the extension asks for access to all sites ("Read and change all your data on all websites"). The script that runs on pages only watches for a text selection to show the icon; nothing is sent to your server until you click an action. Pages opened before installing or reloading the extension need a refresh to show the icon.

## API

All `/v1/*` endpoints require `Authorization: Bearer <API_TOKEN>`.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/health` | | No auth |
| GET | `/v1/info` | | Version, model, limits |
| POST | `/v1/translate` | `{"text", "target": "auto"\|"en"\|"vi", "stream", "retry"}` | |
| POST | `/v1/correct` | `{"text", "stream", "retry"}` | |
| POST | `/v1/explain` | `{"text", "corrected", "lang": "vi"\|"en", "stream"}` | Explains each grammar fix |
| POST | `/v1/rewrite` | `{"text", "tone", "stream", "retry"}` | `tone`: one of the presets in `/v1/info` |
| POST | `/v1/lookup` | `{"word", "context", "target": "auto"\|"en"\|"vi"}` | JSON only (no streaming) |

`stream` defaults to `true`. `retry: true` uses a higher temperature to get a different wording.

With `stream: true` (default) the response is Server-Sent Events, each `data:` line a JSON object: `{"type":"meta","target":"vi"}` (translate only), `{"type":"delta","text":"..."}`, then `{"type":"done"}` or `{"type":"error","message":"..."}`. With `stream: false` the response is `{"result": "...", "target": "vi"}`.

## Quality eval

`server/eval/` runs a set of test sentences (`eval/cases.jsonl`) through one or more models using the server's own prompts, checks the outputs automatically (right language, no Chinese characters leaking in, expected keywords, correct sentences left unchanged, concise rewrites actually shorter, valid dictionary JSON) and writes a Markdown report with every output side by side plus timings.

Run it inside the server container, where Ollama is reachable:

```bash
cd lingonest/server
docker compose exec ollama ollama pull gemma3:4b          # any extra model to compare
docker compose exec lingonest python -m eval.run --models qwen3:4b-instruct,gemma3:4b --out /tmp/eval
docker compose cp lingonest:/tmp/eval ./eval/results/latest
# open eval/results/latest/report.md
```

Options: `--only translate,correct` to run some modes, `--no-think on|off` (default: the server's `LLM_NO_THINK`), `--cases my-cases.jsonl`. Add your own real sentences to `cases.jsonl`: they are the best test of what you actually write. Run the eval again after every prompt or model change.

## Development

```bash
# server
cd server && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest

# extension (Node 20+)
cd extension && npm test
```
