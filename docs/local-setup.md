# Running LingoNest on your own computer

Run the LingoNest server on the same computer as the browser, without Docker. Use this when
you cannot reach a shared server, for example when a company proxy blocks it: the extension
then talks to `http://127.0.0.1:8080` on your own computer, and only the server's calls to
Groq (`api.groq.com`) leave it.

Before you start, check that your network reaches Groq: open
<https://api.groq.com/openai/v1/models> in the browser. A JSON error such as
`"Invalid API Key"` means it does; a block page means this setup cannot work on that
network either. Also make sure your company allows sending text to an outside AI service.

- [What you need](#what-you-need)
- [First run](#first-run)
- [Start it at every login](#start-it-at-every-login)
- [Settings](#settings)
- [Company proxies](#company-proxies)
- [Updating](#updating)
- [Troubleshooting](#troubleshooting)
- [With Docker instead](#with-docker-instead)

## What you need

- **Python 3.10 or later.** Windows: from [python.org](https://www.python.org/downloads/)
  (tick **Add python.exe to PATH** in the installer) or the Microsoft Store. macOS: from
  python.org or `brew install python`. Linux: usually installed; on Debian/Ubuntu also
  `sudo apt install python3-venv`.
- **The LingoNest source.** On the
  [latest release](https://github.com/hungnguyen7/lingonest/releases/latest), download
  **Source code (zip)** and extract it into a folder you keep, then rename it to
  `lingonest` (for example `C:\Users\<you>\lingonest` or `~/lingonest`). Or `git clone` the
  repository.
- **A Groq API key**, free at [console.groq.com/keys](https://console.groq.com/keys).
- **The extension**, installed as in [docs/setup.md](setup.md#from-a-release) (Chrome, Edge,
  Brave) or [Firefox](setup.md#firefox).

## First run

Windows: open the `lingonest\server` folder and double-click **`run-local.cmd`**.

Linux or macOS:

```bash
cd ~/lingonest/server
./run-local.sh
```

The first run creates the Python environment (`server/.venv`), installs the packages
(about 30 seconds), writes the settings file `server/.env.local` with a new random API token,
and starts the server:

```
Created .env.local with a new API token.
Installing Python packages (first run, or they changed)...
LingoNest server is starting.
In the LingoNest extension's Settings enter:
  Server URL:   http://127.0.0.1:8080
  API token:    3f9a...c21e
  Groq API key: your own key from https://console.groq.com/keys
Keep this window open while you use LingoNest; close it (or press Ctrl+C) to stop.
```

Enter those three values in the extension's Settings and click **Save & test connection**:
it shows "Connected ... Groq key OK". Running it again later skips the setup and starts
straight away.

## Start it at every login

So you never have to open the window again, run once:

| | Install | Remove |
|---|---|---|
| Windows | `run-local.cmd --install` | `run-local.cmd --uninstall` |
| Linux, macOS | `./run-local.sh --install` | `./run-local.sh --uninstall` |

(On Windows, open a Command Prompt in the `server` folder: type `cmd` in the folder's
address bar and press Enter.)

It starts the server now and at every login, in the background with no window, and
restarts it if it fails. Under the hood: Windows adds a `LingoNest` entry to your user's
startup programs (no administrator rights needed), macOS a LaunchAgent
(`~/Library/LaunchAgents/com.lingonest.server.plist`), Linux a systemd user service
(`~/.config/systemd/user/lingonest.service`).

The startup entry points at this folder: do not move or rename it afterwards (or run
`--uninstall` first, move it, then `--install` again).

## Settings

`server/.env.local`, written on the first run:

| Variable | Default | Meaning |
|---|---|---|
| `API_TOKEN` | random | What the extension sends. Only programs on this computer can reach the server anyway. |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | The model provider. |
| `LLM_MODEL` | `openai/gpt-oss-120b` | The model. |
| `LLM_KEY_FROM_CLIENT` | `true` | Your Groq key comes from the extension and is never stored here. Set it to `false` and add `LLM_API_KEY=gsk_...` to keep the key here instead. |
| `PORT` | `8080` | Port on `127.0.0.1`. Change it if another program uses 8080, and change the Server URL in the extension to match. |
| `HTTPS_PROXY` | not set | See below. |

After editing it, restart the server: close and reopen the window, or with `--install`,
log out and back in.

## Company proxies

- **Proxy that inspects HTTPS** (Zscaler, Fortinet, Netskope...): the server trusts the
  certificates your operating system trusts, so it works where the browser works. Nothing
  to set.
- **Proxy that needs an address:** Windows' own proxy setting is picked up. If your company
  gives you an address to configure in programs, add it to `.env.local`:
  `HTTPS_PROXY=http://proxy.example.com:8080`. A proxy that needs a PAC file or a login
  is not supported.

## Updating

Download the new release's source zip and extract it **over the same `lingonest` folder**,
replacing the files. `.venv` and `.env.local` are kept, and new packages install
themselves on the next start. Then restart the server (with `--install`: log out and back
in).

## Troubleshooting

Run the script without options: it shows errors in the window.

| What you see | What to do |
|---|---|
| "LingoNest is already running on port 8080" | It is running (probably from `--install`), and it prints the settings again. |
| "Port 8080 is used by another program" | Set another `PORT=` in `.env.local`, and the same port in the extension's Server URL. |
| Extension: "Server unreachable" | The server is not running: start it, or check the log. |
| Extension: "Groq rejected your API key" | Check the key in the extension's Settings. |
| Connected, but translating fails with a connection or certificate error | The server cannot reach Groq: the proxy blocks it, or see [Company proxies](#company-proxies). |
| "Install Python 3.10 or later" | Install Python (see [What you need](#what-you-need)) and run the script again. |

Logs of the background server: `server/lingonest.log` on Windows and macOS;
`journalctl --user -u lingonest` on Linux.

## With Docker instead

If Docker is already installed (Docker Desktop needs a paid subscription in companies with
more than 250 employees or more than $10 million in revenue), the regular setup works too:
follow [docs/setup.md](setup.md#server), and in `server/.env` remove `COMPOSE_PROFILES`
and set the Groq lines from [Sharing with colleagues](setup.md#sharing-with-colleagues).
Docker restarts the server after a reboot, as long as Docker Desktop itself starts at login.
