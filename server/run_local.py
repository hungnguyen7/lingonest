"""Run the LingoNest server on this computer, without Docker.

Started by run-local.sh (Linux, macOS) or run-local.cmd (Windows), which make the virtual
environment first. On the first run it writes .env.local (Groq, each user brings their own
key), installs the Python packages, and prints what to enter in the extension's settings.

  run_local.py              run in this window
  run_local.py --install    start in the background at every login (and now)
  run_local.py --uninstall  stop it and remove that
  run_local.py --serve      what the login entry runs (no banner)
  run_local.py --background Windows login entry: --serve, restarted if it fails, logged to a file
"""
from __future__ import annotations

import hashlib
import importlib
import json
import ntpath
import os
import secrets
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = Path(__file__).resolve()
ENV_FILE = HERE / ".env.local"
LOG_FILE = HERE / "lingonest.log"
REQUIREMENTS = [HERE / "requirements.txt", HERE / "requirements-local.txt"]
STAMP = Path(sys.prefix) / ".lingonest-requirements"
PID_FILE = Path(sys.prefix) / ".lingonest.pid"
HOST = "127.0.0.1"
LABEL = "com.lingonest.server"
USAGE = "Usage: run-local [--install | --uninstall]"


# ---- settings -------------------------------------------------------------------------

def parse_env(text: str) -> dict[str, str]:
    env = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def new_env_text(token: str) -> str:
    return f"""# LingoNest on this computer. Edit, then restart it (log out and in, or run-local again).
# Only programs on this computer can reach the server (it listens on {HOST}).
API_TOKEN={token}
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=openai/gpt-oss-120b
# Each user enters their own Groq key in the extension; none is stored here.
LLM_KEY_FROM_CLIENT=true
PORT=8080
# Behind a company proxy that needs an address, uncomment and fill in:
# HTTPS_PROXY=http://proxy.example.com:8080
"""


def ensure_env_file(path: Path = ENV_FILE) -> bool:
    """Write a new settings file with a random token. Returns True when it was created."""
    if path.exists():
        return False
    path.write_text(new_env_text(secrets.token_hex(32)))
    return True


def apply_env(values: dict[str, str], environ=os.environ) -> None:
    for key, value in values.items():
        environ.setdefault(key, value)


def requirements_stamp(files: list[Path]) -> str:
    h = hashlib.sha256()
    for f in files:
        h.update(f.read_bytes())
    return h.hexdigest()


def port_free(port: int) -> bool:
    with socket.socket() as s:
        try:
            s.bind((HOST, port))
        except OSError:
            return False
    return True


def lingonest_answers(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://{HOST}:{port}/health", timeout=2) as r:
            return json.load(r).get("status") == "ok"
    except Exception:  # noqa: BLE001
        return False


def install_requirements() -> None:
    stamp = requirements_stamp(REQUIREMENTS)
    if STAMP.exists() and STAMP.read_text() == stamp:
        return
    print("Installing Python packages (first run, or they changed)...", flush=True)
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "--disable-pip-version-check",
                           "-r", str(HERE / "requirements-local.txt")], cwd=HERE)
    STAMP.write_text(stamp)
    importlib.invalidate_caches()


def use_system_certificates() -> None:
    # Company proxies that inspect HTTPS sign with their own root certificate, which the
    # operating system trusts but Python's bundled list does not.
    try:
        import truststore
        truststore.inject_into_ssl()
    except Exception as e:  # noqa: BLE001 - still works without it, outside such proxies
        print(f"(Using Python's own certificate list: {e})", flush=True)


def prepare() -> int:
    """Settings file, packages. Returns the port."""
    if ensure_env_file():
        print(f"Created {ENV_FILE.name} with a new API token.", flush=True)
    apply_env(parse_env(ENV_FILE.read_text()))
    install_requirements()
    return int(os.environ.get("PORT", "8080"))


def banner(port: int) -> str:
    return f"""
In the LingoNest extension's Settings enter:
  Server URL:   http://{HOST}:{port}
  API token:    {os.environ['API_TOKEN']}
  Groq API key: your own key from https://console.groq.com/keys
"""


def serve(port: int) -> None:
    use_system_certificates()
    sys.path.insert(0, str(HERE))
    os.chdir(HERE)
    import uvicorn
    uvicorn.run("app.main:build_from_env", factory=True, host=HOST, port=port, log_level="warning")


# ---- start at login ---------------------------------------------------------------------

def systemd_unit(python: str, script: str) -> str:
    return f"""[Unit]
Description=LingoNest server
After=network-online.target

[Service]
ExecStart="{python}" "{script}" --serve
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
"""


def launchd_plist(python: str, script: str, log: str) -> str:
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>{python}</string>
    <string>{script}</string>
    <string>--serve</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>10</integer>
  <key>StandardOutPath</key>
  <string>{log}</string>
  <key>StandardErrorPath</key>
  <string>{log}</string>
</dict>
</plist>
"""


def windows_run_command(python: str, script: str) -> str:
    pythonw = ntpath.join(ntpath.dirname(python), "pythonw.exe")
    return f'"{pythonw}" "{script}" --background'


SYSTEMD_FILE = Path.home() / ".config/systemd/user/lingonest.service"
LAUNCHD_FILE = Path.home() / f"Library/LaunchAgents/{LABEL}.plist"
WIN_RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"


def install() -> int:
    port = prepare()
    if sys.platform == "win32":
        import winreg
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, WIN_RUN_KEY) as k:
            winreg.SetValueEx(k, "LingoNest", 0, winreg.REG_SZ, windows_run_command(sys.executable, str(SCRIPT)))
        if not lingonest_answers(port):
            pythonw = windows_run_command(sys.executable, str(SCRIPT)).split('"')[1]
            subprocess.Popen([pythonw, str(SCRIPT), "--background"], close_fds=True,
                             creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
        how = "run-local.cmd --uninstall"
    elif sys.platform == "darwin":
        LAUNCHD_FILE.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["launchctl", "bootout", f"gui/{os.getuid()}/{LABEL}"], capture_output=True)
        LAUNCHD_FILE.write_text(launchd_plist(sys.executable, str(SCRIPT), str(LOG_FILE)))
        subprocess.check_call(["launchctl", "bootstrap", f"gui/{os.getuid()}", str(LAUNCHD_FILE)])
        how = "./run-local.sh --uninstall"
    else:
        SYSTEMD_FILE.parent.mkdir(parents=True, exist_ok=True)
        SYSTEMD_FILE.write_text(systemd_unit(sys.executable, str(SCRIPT)))
        subprocess.check_call(["systemctl", "--user", "daemon-reload"])
        subprocess.check_call(["systemctl", "--user", "enable", "--now", "lingonest.service"])
        how = "./run-local.sh --uninstall"

    for _ in range(30):
        if lingonest_answers(port):
            break
        time.sleep(1)
    else:
        print(f"Installed, but the server did not answer yet: see {LOG_FILE}"
              + ("" if sys.platform in ("win32", "darwin") else " or: journalctl --user -u lingonest"))
        return 1
    print("Installed: LingoNest starts in the background every time you log in.")
    print(f"It is running now. Remove it with: {how}")
    print(banner(port))
    return 0


def uninstall() -> int:
    if sys.platform == "win32":
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, WIN_RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
                winreg.DeleteValue(k, "LingoNest")
        except FileNotFoundError:
            pass
        if PID_FILE.exists():
            subprocess.run(["taskkill", "/PID", PID_FILE.read_text().strip(), "/T", "/F"], capture_output=True)
            PID_FILE.unlink(missing_ok=True)
    elif sys.platform == "darwin":
        subprocess.run(["launchctl", "bootout", f"gui/{os.getuid()}/{LABEL}"], capture_output=True)
        LAUNCHD_FILE.unlink(missing_ok=True)
    else:
        subprocess.run(["systemctl", "--user", "disable", "--now", "lingonest.service"], capture_output=True)
        SYSTEMD_FILE.unlink(missing_ok=True)
        subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True)
    print("Removed: LingoNest no longer starts at login, and it is stopped.")
    return 0


def background() -> int:
    """Windows login entry (pythonw, no window): keep --serve running, log to a file."""
    log = open(LOG_FILE, "a", buffering=1, encoding="utf-8")
    sys.stdout = sys.stderr = log
    PID_FILE.write_text(str(os.getpid()))
    while True:
        print(time.strftime("%Y-%m-%d %H:%M:%S"), "starting", flush=True)
        code = subprocess.call([sys.executable, str(SCRIPT), "--serve"], stdout=log, stderr=log,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        if code == 0:
            return 0
        time.sleep(10)


# ---- main -------------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    mode = args[0] if args else ""
    if len(args) > 1 or mode not in ("", "--install", "--uninstall", "--serve", "--background"):
        print(USAGE)
        return 2
    if sys.version_info < (3, 10):
        print("LingoNest needs Python 3.10 or later.")
        return 1
    if mode == "--install":
        return install()
    if mode == "--uninstall":
        return uninstall()
    if mode == "--background":
        return background()

    port = prepare()
    if not port_free(port):
        if lingonest_answers(port):
            print(f"LingoNest is already running on port {port}.")
            if mode == "":
                print(banner(port))
            return 0  # 0: the login entry must not keep restarting it
        print(f"Port {port} is used by another program: set another PORT= in {ENV_FILE}")
        return 1
    if mode == "":
        print("LingoNest server is starting." + banner(port)
              + "Keep this window open while you use LingoNest; close it (or press Ctrl+C) to stop.\n",
              flush=True)
    serve(port)
    return 0


if __name__ == "__main__":
    sys.exit(main())
