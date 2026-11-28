import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main
from app.viewer import VOICE_DEMO_DIR

ROOT = Path(__file__).resolve().parents[2]
CORE = VOICE_DEMO_DIR / "voice-core.js"
SWIFT = ROOT / "ios/Safeguard/Protect/SafetyStateMachine.swift"

client = TestClient(main.app)


def run_js(script: str):
    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    program = f"const V = require({json.dumps(str(CORE))});\n{script}"
    done = subprocess.run([node, "-e", program], capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def swift_list(name: str) -> list[str]:
    block = re.search(rf"public var {name} = \[(.*?)\]", SWIFT.read_text(), re.S).group(1)
    return re.findall(r'"([^"]*)"', block)


@pytest.mark.parametrize(
    "swift, js",
    [("distressWords", "DISTRESS_WORDS"), ("safePhrases", "SAFE_PHRASES"), ("unsafePhrases", "UNSAFE_PHRASES")],
)
def test_demo_uses_the_app_word_lists(swift, js):
    assert run_js(f"console.log(JSON.stringify(V.{js}))") == swift_list(swift)


def scenario(steps: str):
    return run_js(
        "const said = []; const s = new V.Session((t, v) => { if (t === 'speak') said.push(v); });\n"
        f"const out = [];\n{steps}\nconsole.log(JSON.stringify({{ out, said }}));"
    )


def test_distress_word_counts_down_then_starts_sos():
    got = scenario("s.start(); s.hear('Bachaao!', 0); out.push(s.state); s.tick(4.9); out.push(s.state); s.tick(5); out.push(s.state);")
    assert got["out"] == ["countdown", "countdown", "unsafe"]


def test_safe_phrase_cancels_the_countdown_and_ends_sos():
    got = scenario(
        "s.start(); s.hear('help me', 0); s.hear('open calculator', 2); out.push(s.state);"
        "s.hear('help me', 5); out.push(s.state);"
        "s.hear('app store kholo', 20); out.push(s.state); s.hear('calculator kholo', 25); out.push(s.state);"
    )
    assert got["out"] == ["monitoring", "monitoring", "unsafe", "safe"]


def test_danger_phrase_skips_the_countdown():
    got = scenario("s.start(); s.hear('please open app store', 0); out.push(s.state);")
    assert got["out"] == ["unsafe"]


def test_no_reply_to_the_spoken_question_starts_sos():
    got = scenario(
        "s.start(); s.sense(0); s.tick(6); out.push(s.state); s.tick(60); out.push(s.state);"
        "s.askStarted(60); s.tick(69.9); out.push(s.state); s.tick(70); out.push(s.state, s.cause);"
    )
    assert got["out"] == ["asking", "asking", "asking", "unsafe", "no reply"]
    assert got["said"] == ["Are you safe?"]


def test_stop_command_needs_a_spoken_yes():
    got = scenario(
        "s.start(); s.hear('Safeguard band karo', 0); out.push(s.state); s.hear('haan', 2); out.push(s.state);"
        "s.start(); s.hear('Safeguard stop protecting', 10); s.hear('nahi', 11); out.push(s.state);"
    )
    assert got["out"] == ["monitoring", "idle", "monitoring"]


def test_own_voice_cannot_confirm_or_trigger():
    got = scenario(
        "s.start(); s.hear('Safeguard stop protecting', 0);"
        "s.hear('say yes to confirm', 1, { speaking: true }); out.push(s.state);"
        "s.hear('help', 2, { speaking: true }); out.push(s.state);"
    )
    assert got["out"] == ["monitoring", "monitoring"]


def test_partial_then_final_acts_once():
    got = scenario(
        "s.start(); s.hear('help', 0, { final: false }); out.push(s.state); s.reply('tap', 1);"
        "s.hear('help me', 20, { final: true }); out.push(s.state);"
    )
    assert got["out"] == ["countdown", "monitoring"]


def test_ordinary_talk_triggers_nothing():
    got = scenario("s.start(); s.hear('I will see you at the bus stop', 0); out.push(s.state);")
    assert got["out"] == ["monitoring"]


def test_voice_page_and_script_are_served_without_keys():
    page = client.get("/voice")
    assert page.status_code == 200 and "Safeguard voice demo" in page.text
    assert "__SETUP_NOTICE__" not in page.text
    script = client.get("/voice-core.js")
    assert script.status_code == 200 and "SafeguardVoice" in script.text


def test_home_page_follows_the_setting(monkeypatch):
    assert "Safeguard guardian" in client.get("/").text
    monkeypatch.setattr(main, "SETTINGS", type("S", (), {**{k: getattr(main.SETTINGS, k) for k in ("meta_model_api_key", "notify_mode", "telegram_bot_token", "accounts_enabled")}, "home_page": "voice"})())
    assert "Safeguard voice demo" in client.get("/").text
