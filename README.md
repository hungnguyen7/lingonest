# LingoNest

Self-hosted translation & English grammar correction — a DeepL-style browser extension backed by a local LLM running on a home server.

## Architecture

```
Browser Extension (Chrome/Firefox, MV3)
   │  select text → popup / context menu / shortcut
   ▼
HTTPS + token (Tailscale / Cloudflare Tunnel)
   ▼
Home server: API wrapper → Ollama (Qwen3 4B / Gemma 3 4B)
```

## Structure

```
lingonest/
├── extension/   # Browser extension (Manifest V3)
└── server/      # API wrapper around Ollama
```

## Features (planned)

- Translate EN ↔ VI
- Fix English grammar with diff view
- Rewrite with tone (formal / casual)
- Streaming responses
