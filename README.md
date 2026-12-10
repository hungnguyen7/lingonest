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

## Features (planned)

- Translate EN ↔ VI
- Fix English grammar with diff view
- Rewrite with tone (formal / casual)
- Streaming responses
