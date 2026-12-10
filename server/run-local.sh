#!/bin/sh
# Runs the LingoNest server on this computer (Linux, macOS). See docs/local-setup.md.
#   ./run-local.sh              run in this terminal
#   ./run-local.sh --install    start in the background at every login
#   ./run-local.sh --uninstall  undo that
set -e
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
  if ! command -v python3 >/dev/null 2>&1; then
    echo "Install Python 3.10 or later first: https://www.python.org/downloads/"
    exit 1
  fi
  python3 -m venv .venv || {
    echo "Could not create the Python environment. On Debian/Ubuntu: sudo apt install python3-venv"
    rm -rf .venv
    exit 1
  }
fi
exec .venv/bin/python run_local.py "$@"
