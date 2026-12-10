# LingoNest setup

How to run the LingoNest server, install the browser extension, and maintain both. For what
LingoNest does and how to use it, see the [README](../README.md).

- [How it fits together](#how-it-fits-together)
- [Server](#server)
- [Choosing a model](#choosing-a-model)
- [Sharing with colleagues](#sharing-with-colleagues)
- [Exposing the server](#exposing-the-server)
- [Extension](#extension)
- [Updating](#updating)
- [Making a release](#making-a-release)
- [Quality eval](#quality-eval)
- [API](#api)
- [Development](#development)

To run the server on your own computer instead (no Docker, e.g. behind a company proxy), see
[local-setup.md](local-setup.md).

## How it fits together

```
Browser extension (Chrome / Edge / Brave / Firefox, Manifest V3)
   │  HTTPS + bearer token (+ the user's Groq key, if the server asks for one)
   ▼
Cloudflare Tunnel / reverse proxy / Tailscale    (or nothing: server on the same computer)
   ▼
LingoNest server (FastAPI, Docker or run-local): prompts, auth, streaming
   ▼
LLM backend, any OpenAI-compatible API: Groq / Ollama (bundled) / llama.cpp / vLLM
```

The server makes no assumption about where it runs or where the model lives:

- All server config comes from environment variables (see `server/.env.example`). It talks
  to the model through an OpenAI-compatible API, so swapping Ollama for vLLM or a cloud
  provider is a config change. The API and the model can run on different machines.
- Auth is always on: every `/v1/*` call needs the bearer token, even on a LAN. TLS is
  terminated in front of the server (Cloudflare Tunnel, Caddy, …).
- The server stores no text. History lives only in the browser.
- The extension's server URL and token are entered in its Settings page, never hardcoded.

## Server

Requirements: Docker with Compose. A GPU is optional: a 4-core CPU runs a 4B model at
roughly 1–4 s per sentence; leave about 4 GB of free RAM for it.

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

The server listens on `127.0.0.1:8080` only. If that port is taken, set `PORT=` in `.env`.

Quick test (uses the token from `.env`):

```bash
TOKEN=$(grep ^API_TOKEN .env | cut -d= -f2)
curl -s http://127.0.0.1:8080/v1/correct -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"text":"he go to school yesterday","stream":false}'
```

With `LLM_KEY_FROM_CLIENT=true`, add your own key: `-H "X-LLM-Key: gsk_..."`.

### Settings (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `API_TOKEN` | *(required)* | Bearer token the extension sends. The server refuses to start without it. |
| `PORT` | `8080` | Host port, bound to `127.0.0.1`. |
| `LLM_BASE_URL` | `http://ollama:11434/v1` | Any OpenAI-compatible endpoint. |
| `LLM_MODEL` | `qwen3:4b-instruct` | Model name at that endpoint. |
| `LLM_API_KEY` | *(empty)* | Only for cloud backends. |
| `LLM_KEY_FROM_CLIENT` | `false` | `true`: each user enters their own key in the extension (sent as `X-LLM-Key`) and `LLM_API_KEY` stays empty. See [Sharing with colleagues](#sharing-with-colleagues). |
| `LLM_NO_THINK` | `false` | Appends `/no_think` to prompts, for hybrid thinking models that honour it. |
| `LLM_TIMEOUT` | `120` | Seconds to wait for the model. |
| `MAX_INPUT_CHARS` | `5000` | Longest text accepted. |

### Using a model elsewhere

To use a model on another machine or a cloud API, point `LLM_BASE_URL` at it, set
`LLM_API_KEY`, and delete the `COMPOSE_PROFILES=ollama` line from `.env`. Compose then
runs only LingoNest: no Ollama container, no model download, about 100 MB of RAM. This
fits a small VPS. For example, Groq's free tier:

```bash
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=openai/gpt-oss-120b
LLM_API_KEY=gsk_...          # from console.groq.com
```

Free tiers have daily limits and may use what you send, so check the provider's terms.

## Sharing with colleagues

To let colleagues use your server, each with their own free Groq quota, have the server
store no key at all:

```bash
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=openai/gpt-oss-120b
LLM_API_KEY=
LLM_KEY_FROM_CLIENT=true
```

Then give each colleague:

1. The extension zip, from the [latest release](https://github.com/hungnguyen7/lingonest/releases/latest),
   with the [install steps](#from-a-release).
2. Your server URL and `API_TOKEN`. The token only keeps strangers out; it spends no
   quota.
3. A pointer to [console.groq.com/keys](https://console.groq.com/keys) to create their
   own key, which goes in **Groq API key** in LingoNest settings. Save shows
   "Groq key OK" when it works.

The server sends each request to Groq with the key that came with it, and still decides
the model and URL. A request with no key gets HTTP 401. Keys are never logged or stored on
the server, but they do pass through it: tell colleagues that whoever runs the server
could read them.

## Choosing a model

**Groq** (free tier, no GPU needed): `openai/gpt-oss-120b` is fast and translates well; set it
up as in [Using a model elsewhere](#using-a-model-elsewhere) or
[Sharing with colleagues](#sharing-with-colleagues).

**Ollama** on your own machine: use a **non-thinking** model. A thinking model reasons for minutes before every answer on a
CPU: with current Ollama the `qwen3:4b` tag is the thinking-only Qwen3-4B-Thinking-2507 and
ignores `/no_think`, so use `qwen3:4b-instruct`.

To try another model: `docker compose exec ollama ollama pull gemma3:4b`, set
`LLM_MODEL=gemma3:4b` in `.env`, then `docker compose up -d`. Compare models with the
[quality eval](#quality-eval) before switching.

## Exposing the server

The extension needs an HTTPS URL. Two ways with Cloudflare:

**Tunnel managed in the dashboard.** In Cloudflare Zero Trust → Networks → Tunnels → your
tunnel → **Public Hostname**, add:

| Field | Value |
|---|---|
| Hostname | `lingonest.<your-domain>` |
| Service | `http://localhost:8080` |

If `cloudflared` itself runs in Docker, `localhost` is the cloudflared container: attach it
to the compose network (`server_default`) and use `http://lingonest:8080` instead.

**Tunnel run next to the server** (on a host where `cloudflared tunnel login` was done):

```bash
cloudflared tunnel create lingonest                 # writes ~/.cloudflared/<id>.json
mkdir -p data/cloudflared && mv ~/.cloudflared/<id>.json data/cloudflared/creds.json && chmod 600 data/cloudflared/creds.json
cloudflared tunnel route dns lingonest lingonest.<your-domain>
echo "TUNNEL_ID=<id>" >> .env                       # plus HOST_UID/HOST_GID if your uid is not 1000
docker compose -f docker-compose.yml -f docker-compose.tunnel.yml up -d
```

Optional extra layer: protect the hostname with a Cloudflare Access application using a
**Service Auth** policy, create a service token, and enter its Client ID and Secret in the
extension's Settings.

## Extension

Chrome, Edge or Brave (Chrome 116 or later); Firefox: see [Firefox](#firefox). Install it from a release zip (no git needed,
e.g. on a work computer), or from a clone of the repository.

### From a release

The zip holds the extension files directly, with no folder around them. Unzip it into a new,
empty folder that you keep: the browser loads the extension from that folder every time it
starts, so do not delete or move it after installing.

**1. Download and unzip.**
[lingonest-extension.zip](https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-extension.zip)
is always the latest release; versioned zips are on the
[Releases page](https://github.com/hungnguyen7/lingonest/releases).

Linux or macOS, in a terminal:

```bash
mkdir -p ~/lingonest-extension
cd ~/lingonest-extension
curl -LO https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-extension.zip
unzip -o lingonest-extension.zip
rm lingonest-extension.zip
ls manifest.json            # must print manifest.json: this is the folder to load
```

Windows, in PowerShell:

```powershell
mkdir $HOME\lingonest-extension
cd $HOME\lingonest-extension
curl.exe -LO https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-extension.zip
Expand-Archive lingonest-extension.zip -DestinationPath . -Force
del lingonest-extension.zip
dir manifest.json
```

Or with the file manager: download the zip, create a folder such as
`lingonest-extension` in your home folder, move the zip into it and extract it there
("Extract Here" on Linux, double-click on macOS, "Extract All…" on Windows). The right
folder is the one with `manifest.json`, `background.js` and the `icons` folder directly
inside it. If extracting made another folder inside it, choose that inner folder instead.

**2. Load it in the browser.**

1. Open `chrome://extensions` (`edge://extensions` in Edge, `brave://extensions` in Brave).
2. Turn on **Developer mode** (top right in Chrome; in the left sidebar in Edge).
3. Click **Load unpacked** and select the folder from step 1, the one with
   `manifest.json` in it (`~/lingonest-extension`, i.e. `/home/<you>/lingonest-extension`,
   `/Users/<you>/lingonest-extension` or `C:\Users\<you>\lingonest-extension`).
   "Manifest file is missing or unreadable" means you chose a folder above or below it.
4. Pin LingoNest from the puzzle-piece menu in the toolbar so its icon stays visible.

**3. Fill in Settings.** The Settings page opens on its own after installing (later:
toolbar icon → ⚙):

- **Server URL:** `https://lingonest.<your-domain>`.
- **API token:** `API_TOKEN` from the server's `.env`.
- **Groq API key:** your own key from [console.groq.com/keys](https://console.groq.com/keys),
  when the server runs with `LLM_KEY_FROM_CLIENT=true` (see
  [Sharing with colleagues](#sharing-with-colleagues)). Leave it empty otherwise.

Click **Save & test connection**. It shows the model name when the connection works, and
"Groq key OK" when the key was checked.

**4. Refresh the tabs** that were already open, so the selection icon appears on them.

### From the repository

Clone the repository, then follow steps 2 to 4 above and select the `extension/` folder of
the clone in **Load unpacked**.

### Firefox

Firefox 128 or later (desktop). The release has `lingonest-firefox.xpi`, signed by Mozilla
(not listed on addons.mozilla.org):

1. Download
   [lingonest-firefox.xpi](https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-firefox.xpi)
   (always the latest release). Firefox saves it like any download.
2. Drag the downloaded file onto a Firefox window, or open `about:addons` → ⚙ →
   **Install Add-on From File…** and choose it. Firefox lists the permissions (access to
   all sites, and that the text you select is sent off your computer): click **Add**.
3. Fill in Settings as in step 3 above (toolbar icon → ⚙, or `about:addons` → LingoNest →
   **Preferences**), then refresh the tabs that were already open.

Firefox checks for new versions itself and updates LingoNest, like any other add-on: no
need to download the new release. Settings are kept.

Shortcuts: none are set by default. Assign them at `about:addons` → ⚙ → **Manage Extension
Shortcuts** (suggestions in the [README](../README.md#keyboard-shortcuts)).

To try an unsigned build (e.g. from a clone): `cd extension && npm run pack`, then in
`about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** select
`dist/firefox/manifest.json`. It stays only until Firefox restarts.

**Shortcuts.** None are set by default, so LingoNest never takes a key another extension
or the browser uses. Assign your own at `chrome://extensions/shortcuts` (Settings →
**Change shortcuts**); the [README](../README.md#keyboard-shortcuts) lists the commands.

**Work computers.** Managed Chrome may block Developer mode or extensions that do not
come from the Chrome Web Store: check `chrome://policy` for `ExtensionDeveloperModeSettings`
and `ExtensionInstallBlocklist`. The network there must also reach your server URL: a
company proxy that blocks it makes the connection test say "Blocked before reaching the
server (HTTP 403)". Ask IT to allow the hostname, or run the server on that computer as in
[local-setup.md](local-setup.md).

**Permissions.** The selection icon has to run on every page, so the extension asks for
access to all sites ("Read and change all your data on all websites"). The script on pages
only watches for a text selection to show the icon; nothing is sent to your server until
you choose an action.

## Updating

- **Extension (Firefox):** nothing to do: Firefox updates it from the release, as it does
  other add-ons (`about:addons` → ⚙ → **Check for Updates** to do it now).
- **Extension (Chrome, Edge, Brave):** unzip the new release over the same folder (or `git pull`), then reload
  LingoNest in `chrome://extensions` (the ⟳ button on its card) and refresh open tabs. On
  Linux or macOS:

  ```bash
  cd ~/lingonest-extension
  curl -LO https://github.com/hungnguyen7/lingonest/releases/latest/download/lingonest-extension.zip
  unzip -o lingonest-extension.zip && rm lingonest-extension.zip
  ```

  Files dropped from a release stay behind in the folder but do no harm. Settings, styles and history are
  kept: the extension id is fixed by the `key` in `manifest.json`, whatever the folder. Shortcuts you
  assigned are kept.
- **Server on your own computer** (run-local): see [local-setup.md](local-setup.md#updating).
- **Server:** `git pull` in `server/`, then
  `docker compose up -d --build` (add `-f docker-compose.yml -f docker-compose.tunnel.yml`
  when you run the tunnel this way). `.env` and `data/` are kept.

## Making a release

1. Bump `version` in `extension/manifest.json` (e.g. `0.7.0`) and commit it to `main`.
2. Tag and push:

   ```bash
   git tag v0.7.0 && git push origin v0.7.0
   ```

The **Release** workflow (`.github/workflows/release.yml`) runs the server and extension
tests, refuses a tag that does not match the manifest version, builds the zip and publishes a
GitHub Release with `lingonest-extension-0.7.0.zip` and `lingonest-extension.zip`. It also
has Mozilla sign the Firefox package and attaches `lingonest-firefox-0.7.0.xpi`,
`lingonest-firefox.xpi` and `updates.json` (what installed copies check for updates).

To build locally: `cd extension && npm run pack` (writes to `dist/`). The zip contains
the tracked files of `extension/` without tests, scripts and `package.json`;
`dist/firefox/` holds the same files with the Firefox manifest, which `firefoxManifest()` in
`scripts/pack-lib.mjs` derives from `manifest.json` (background script instead of a
service worker, the add-on id `lingonest@hungnlab.cloud`, the update URL).

**Firefox signing, once:** sign in at [addons.mozilla.org](https://addons.mozilla.org) with
a Firefox account, open **Tools → Manage API Keys** and generate credentials. In the GitHub
repository, **Settings → Secrets and variables → Actions**, add the JWT issuer as
`AMO_JWT_ISSUER` and the JWT secret as `AMO_JWT_SECRET`. Without them the release is still
published, with a warning and no Firefox package. Mozilla signs each version only once: a
re-run of the same tag cannot sign again, so bump the version instead. Updates reach
installed copies only through a release that has `updates.json`.

The `key` in `manifest.json` only fixes the extension id for unpacked installs. Remove it
from the upload if the extension is ever published to the Chrome Web Store.

## Quality eval

`server/eval/` runs a set of test sentences (`eval/cases.jsonl`) through one or more models
with the server's own prompts, checks the outputs automatically (right language, no Chinese
characters leaking in, expected keywords, correct sentences left unchanged, concise
rewrites actually shorter, valid dictionary JSON) and writes a Markdown report with every
output side by side plus timings.

Run it inside the server container, where Ollama is reachable:

```bash
cd lingonest/server
docker compose exec ollama ollama pull gemma3:4b          # any extra model to compare
docker compose exec lingonest python -m eval.run --models qwen3:4b-instruct,gemma3:4b --out /tmp/eval
docker compose cp lingonest:/tmp/eval ./eval/results/latest
# open eval/results/latest/report.md
```

The eval calls the model directly with `LLM_API_KEY`. On a server with
`LLM_KEY_FROM_CLIENT=true` that is empty, so pass a key: `--api-key gsk_...`.

Options: `--only translate,correct` to run some modes, `--no-think on|off` (default: the
server's `LLM_NO_THINK`), `--cases my-cases.jsonl`. Add your own real sentences to
`cases.jsonl`: they are the best test of what you actually write. Run the eval again after
every prompt or model change. On a CPU, keep one model loaded at a time.

## API

All `/v1/*` endpoints require `Authorization: Bearer <API_TOKEN>`. With
`LLM_KEY_FROM_CLIENT=true`, the model endpoints also need `X-LLM-Key: <the user's key>`:
without it they return 401 `missing LLM API key`, and 401 `LLM API key rejected by the
model provider` when the provider refuses it.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/health` | | No auth |
| GET | `/v1/info` | | Version, model, tones, limits, `llm_key_required`. With `X-LLM-Key` sent and required, also `llm_key_ok` (checked with the provider) |
| POST | `/v1/translate` | `{"text", "target": "auto"\|"en"\|"vi", "stream", "retry"}` | |
| POST | `/v1/correct` | `{"text", "stream", "retry"}` | |
| POST | `/v1/explain` | `{"text", "corrected", "lang": "vi"\|"en", "stream"}` | Explains each grammar fix |
| POST | `/v1/rewrite` | `{"text", "tone", "style", "stream", "retry"}` | `tone`: one of the presets in `/v1/info`. `style` (optional, up to `max_style_chars`): free-text instruction that replaces the tone |
| POST | `/v1/lookup` | `{"word", "context", "target": "auto"\|"en"\|"vi"}` | JSON only (no streaming) |

`stream` defaults to `true`. `retry: true` uses a higher temperature to get a different
wording.

With `stream: true` the response is Server-Sent Events, each `data:` line a JSON object:
`{"type":"meta","target":"vi"}` (translate; rewrite with a preset tone sends `{"type":"meta","tone":…}`), `{"type":"delta","text":"..."}`, then
`{"type":"done"}` or `{"type":"error","message":"..."}`. With `stream: false` the response
is `{"result": "...", "target": "vi"}`.

## Development

```
lingonest/
├── extension/   # Browser extension (Manifest V3, plain JS, no build step)
├── server/      # FastAPI wrapper around an OpenAI-compatible LLM backend
└── docs/
```

```bash
# server
cd server && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest

# extension (Node 20+)
cd extension && npm test
```

The landing page is `server/site/` (served at `/`). Its demo video is recorded by
[tools/demo-video](../tools/demo-video/README.md).
