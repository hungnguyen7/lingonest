import socket

import run_local


def test_parse_env_reads_pairs_and_skips_comments():
    text = "# comment\n\nA=1\nB = two words \nC=\"quoted\"\nnot a pair\n"
    assert run_local.parse_env(text) == {"A": "1", "B": "two words", "C": "quoted"}


def test_new_env_file_points_at_groq_with_client_keys():
    env = run_local.parse_env(run_local.new_env_text("tok123"))
    assert env["API_TOKEN"] == "tok123"
    assert env["LLM_BASE_URL"] == "https://api.groq.com/openai/v1"
    assert env["LLM_MODEL"] == "openai/gpt-oss-120b"
    assert env["LLM_KEY_FROM_CLIENT"] == "true"
    assert env["PORT"] == "8080"
    assert "LLM_API_KEY" not in env


def test_ensure_env_file_creates_once(tmp_path):
    path = tmp_path / ".env.local"
    first = run_local.ensure_env_file(path)
    assert first is True
    token = run_local.parse_env(path.read_text())["API_TOKEN"]
    assert len(token) >= 32
    assert run_local.ensure_env_file(path) is False
    assert run_local.parse_env(path.read_text())["API_TOKEN"] == token


def test_apply_env_keeps_values_already_set():
    environ = {"PORT": "9000"}
    run_local.apply_env({"PORT": "8080", "API_TOKEN": "x"}, environ)
    assert environ == {"PORT": "9000", "API_TOKEN": "x"}


def test_requirements_stamp_changes_with_requirements(tmp_path):
    a = tmp_path / "requirements.txt"
    b = tmp_path / "requirements-local.txt"
    a.write_text("fastapi\n")
    b.write_text("-r requirements.txt\ntruststore\n")
    first = run_local.requirements_stamp([a, b])
    assert run_local.requirements_stamp([a, b]) == first
    a.write_text("fastapi\nhttpx\n")
    assert run_local.requirements_stamp([a, b]) != first


def test_port_free_detects_a_taken_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        s.listen()
        port = s.getsockname()[1]
        assert run_local.port_free(port) is False
    assert run_local.port_free(port) is True


PY = "/home/me/lingonest/server/.venv/bin/python"
SCRIPT = "/home/me/lingonest/server/run_local.py"


def test_systemd_unit_runs_the_server_and_restarts_it():
    unit = run_local.systemd_unit(PY, SCRIPT)
    assert f'ExecStart="{PY}" "{SCRIPT}" --serve' in unit
    assert "Restart=on-failure" in unit
    assert "WantedBy=default.target" in unit


def test_launchd_plist_starts_at_login_and_keeps_alive():
    plist = run_local.launchd_plist(PY, SCRIPT, "/home/me/lingonest/server/lingonest.log")
    assert "<string>com.lingonest.server</string>" in plist
    assert f"<string>{PY}</string>" in plist
    assert "<string>--serve</string>" in plist
    assert "<key>RunAtLoad</key>\n  <true/>" in plist
    assert "<key>SuccessfulExit</key>\n    <false/>" in plist


def test_windows_run_command_uses_pythonw_in_background():
    cmd = run_local.windows_run_command(r"C:\Users\me\lingonest\server\.venv\Scripts\python.exe",
                                        r"C:\Users\me\lingonest\server\run_local.py")
    assert cmd == (r'"C:\Users\me\lingonest\server\.venv\Scripts\pythonw.exe" '
                   r'"C:\Users\me\lingonest\server\run_local.py" --background')


def test_main_rejects_unknown_options(capsys):
    assert run_local.main(["--bogus"]) == 2
    assert "--install" in capsys.readouterr().out
