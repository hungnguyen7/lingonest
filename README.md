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
- **Retry** for a different wording
- Replace the selection in place (inputs, textareas, Gmail/Slack-style editors)
- DeepL-style **popup** (click the toolbar icon): type or paste text, `Ctrl+Enter` to run
- **History** of the last 50 requests, stored only in the browser (can be turned off)
- Streaming responses
- Right-click menu and shortcuts: `Alt+Shift+T` translate, `Alt+Shift+G` fix grammar

Planned: tone rewrite (formal / casual), glossary, Firefox.

## Server setup (home server, Docker)

```bash
git clone git@github.com:hungnguyen7/lingonest.git
cd lingonest/server
cp .env.example .env
sed -i "s/^API_TOKEN=.*/API_TOKEN=$(openssl rand -hex 32)/" .env

docker compose up -d --build                      # CPU
# docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build   # NVIDIA GPU

docker compose exec ollama ollama pull qwen3:4b   # once, ~2.5 GB
curl http://127.0.0.1:8080/health                 # {"status":"ok"}
```

Quick test (use the token from `.env`):

```bash
TOKEN=$(grep ^API_TOKEN .env | cut -d= -f2)
curl -s http://127.0.0.1:8080/v1/correct -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"text":"he go to school yesterday","stream":false}'
```

To try another model: `docker compose exec ollama ollama pull gemma3:4b`, set `LLM_MODEL=gemma3:4b` and `LLM_NO_THINK=false` in `.env`, then `docker compose up -d`.

### Expose through Cloudflare Tunnel

In Cloudflare Zero Trust → Networks → Tunnels → your tunnel → **Public Hostname**, add:

| Field | Value |
|---|---|
| Hostname | `lingonest.<your-domain>` |
| Service | `http://localhost:8080` |

If `cloudflared` itself runs in Docker (not on the host), `localhost` is the cloudflared container: attach it to the compose network (`server_default`) and use `http://lingonest:8080` instead.

Optional extra layer: protect the hostname with a Cloudflare Access application using a **Service Auth** policy, create a service token, and enter its Client ID / Secret in the extension settings.

### Running elsewhere

The server only needs the env vars in `.env.example`. To use a model on another machine or a cloud API, point `LLM_BASE_URL` at any OpenAI-compatible endpoint (and set `LLM_API_KEY` if needed); the bundled `ollama` service can then be removed.

## Extension setup (Chrome / Edge / Brave)

1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select the `extension/` folder.
3. The settings page opens: enter the server URL (`https://lingonest.<your-domain>`) and the API token, then **Save & test connection**.

## API

All `/v1/*` endpoints require `Authorization: Bearer <API_TOKEN>`.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/health` | | No auth |
| GET | `/v1/info` | | Version, model, limits |
| POST | `/v1/translate` | `{"text", "target": "auto"\|"en"\|"vi", "stream", "retry"}` | |
| POST | `/v1/correct` | `{"text", "stream", "retry"}` | |
| POST | `/v1/explain` | `{"text", "corrected", "lang": "vi"\|"en", "stream"}` | Explains each grammar fix |

`stream` defaults to `true`. `retry: true` uses a higher temperature to get a different wording.

With `stream: true` (default) the response is Server-Sent Events, each `data:` line a JSON object: `{"type":"meta","target":"vi"}` (translate only), `{"type":"delta","text":"..."}`, then `{"type":"done"}` or `{"type":"error","message":"..."}`. With `stream: false` the response is `{"result": "...", "target": "vi"}`.

## Development

```bash
# server
cd server && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest

# extension (Node 20+)
cd extension && npm test
```
