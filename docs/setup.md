# LingoNest setup

How to install the browser extension, keep it up to date, publish a release and run the
landing page. For what LingoNest does and how to use it, see the [README](../README.md).

- [How it fits together](#how-it-fits-together)
- [Extension](#extension)
- [Updating](#updating)
- [Making a release](#making-a-release)
- [Quality eval](#quality-eval)
- [Landing page](#landing-page)
- [Development](#development)

## How it fits together

```
Browser extension (Chrome / Edge / Brave / Firefox, Manifest V3)
   │  HTTPS, the user's own Groq API key
   ▼
Groq (api.groq.com), model openai/gpt-oss-120b
```

There is no server. The extension builds the prompts (`extension/lib/prompts.js`) and
streams the answer from Groq's OpenAI-compatible API itself (`extension/lib/groq.js`). Each
user brings their own free Groq key, stored only in their browser. History stays in the
browser too.

The model is fixed in `extension/lib/groq.js`. Limits: 5,000 characters of text, 64 for a
dictionary word, 300 for a rewrite style.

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

**3. Paste your Groq API key.** The Settings page opens on its own after installing
(later: toolbar icon → ⚙). Create a key at
[console.groq.com/keys](https://console.groq.com/keys) (free; an account is all it takes),
paste it into **Groq API key** and click **Save & test key**: "Connected · Groq key OK"
means it works.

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
3. Paste your Groq key as in step 3 above (toolbar icon → ⚙, or `about:addons` → LingoNest →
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
and `ExtensionInstallBlocklist`. The network there must also reach `api.groq.com`: when a
proxy or firewall blocks it, the key test says "Cannot reach Groq". Ask IT to allow it.

**Permissions.** The selection icon has to run on every page, so the extension asks for
access to all sites ("Read and change all your data on all websites"). The script on pages
only watches for a text selection to show the icon; nothing is sent to Groq until you
choose an action.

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
- **From 0.8 or earlier** (the versions that needed a LingoNest server): nothing to
  re-enter. The Groq key you saved is kept, and the old server URL, token and Cloudflare
  settings are removed.

## Making a release

1. Bump `version` in `extension/manifest.json` (e.g. `0.10.0`) and commit it to `main`.
2. Tag and push:

   ```bash
   git tag v0.10.0 && git push origin v0.10.0
   ```

The **Release** workflow (`.github/workflows/release.yml`) runs the extension and eval
tests, refuses a tag that does not match the manifest version, builds the zip and publishes a
GitHub Release with `lingonest-extension-0.10.0.zip` and `lingonest-extension.zip`. It also
has Mozilla sign the Firefox package and attaches `lingonest-firefox-0.10.0.xpi`,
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

`tools/eval/` runs a set of test sentences (`cases.jsonl`) through Groq with the
extension's own prompts, checks the outputs automatically (right language, no Chinese
characters leaking in, expected keywords, correct sentences left unchanged, concise
rewrites actually shorter, valid dictionary JSON) and writes a Markdown report with every
output side by side plus timings.

```bash
cd tools/eval
GROQ_API_KEY=gsk_... node run.mjs           # or keep the key in ~/.config/lingonest-demo.key
node run.mjs --only translate,correct
node run.mjs --models openai/gpt-oss-120b,openai/gpt-oss-20b
# open results/<timestamp>/report.md
```

Add your own real sentences to `cases.jsonl`: they are the best test of what you actually
write. Run the eval again after every prompt or model change.

## Landing page

`site/` is the static page at `https://lingonest.hungnlab.cloud` (in Vietnamese). `deploy/`
serves it with nginx and publishes it through a locally managed Cloudflare Tunnel:

```bash
cd deploy
cp .env.example .env          # set TUNNEL_ID
# the tunnel credentials go in data/cloudflared/creds.json (from `cloudflared tunnel create`)
docker compose up -d
```

`docker compose up -d` without the tunnel (leave `COMPOSE_PROFILES` out of `.env`) serves the
page on `http://127.0.0.1:8080` for a local check. To publish a change, copy the repository
to the host (`git archive --prefix=lingonest/ HEAD | ssh <host> tar x`): nginx serves `site/`
straight from disk, no restart needed. Cloudflare caches images, CSS and the video for 4 hours, so
`index.html` links them with `?v=<version>`: bump it when one of them changes.

The demo video and the Settings and popup screenshots are recorded by
[tools/demo-video](../tools/demo-video/README.md).

## Development

```
lingonest/
├── extension/        # Browser extension (Manifest V3, plain JS, no build step)
├── site/             # Landing page
├── deploy/           # nginx + Cloudflare Tunnel for the landing page
├── tools/eval/       # Prompt quality eval against Groq
├── tools/demo-video/ # Records the landing page video
└── docs/
```

```bash
cd extension && npm test      # Node 20+
cd tools/eval && npm test
```
