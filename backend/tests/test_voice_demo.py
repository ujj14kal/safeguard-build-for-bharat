import dataclasses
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
    monkeypatch.setattr(main, "SETTINGS", dataclasses.replace(main.SETTINGS, home_page="voice"))
    assert "Safeguard voice demo" in client.get("/").text


# Hostile speech: the demo must use the iPhone app's own phrase list and rules.

SPEECH_SWIFT = ROOT / "ios/Safeguard/Speech/SpeechConfig.swift"


def swift_speech_patterns() -> list[list]:
    source = SPEECH_SWIFT.read_text()
    blocks = re.split(r"\n    static var (\w+): \[SpeechPattern\] \{", source)
    patterns = []
    for body in blocks[2::2]:
        helpers = {}
        for name, has_category, default, category in re.findall(
            r"func (\w)\(_ phrase: String(, _ category: SpeechCategory)?, _ severity: Double(?: = ([\d.]+))?\)"
            r" -> SpeechPattern \{\s*SpeechPattern\(phrase: phrase, category: (\.\w+|category), severity: severity\)",
            body,
        ):
            helpers[name] = (bool(has_category), float(default) if default else None, category.lstrip("."))
        for match in re.finditer(
            r'SpeechPattern\(\s*phrase: "([^"]*)", category: \.(\w+), severity: ([\d.]+)\s*\)'
            r'|(?<![\w.])(\w)\("([^"]*)"(?:, \.(\w+))?(?:, ([\d.]+))?\)',
            body,
        ):
            if match.group(1) is not None:
                patterns.append([match.group(1), match.group(2), float(match.group(3))])
                continue
            name, phrase, category, severity = match.group(4, 5, 6, 7)
            if name not in helpers:
                continue
            has_category, default, fixed = helpers[name]
            patterns.append([
                phrase,
                category if has_category else fixed,
                float(severity) if severity else default,
            ])
    return patterns


def swift_string_list(name: str) -> list[str]:
    block = re.search(rf"public var {name}: \[String\] = \[(.*?)\]", SPEECH_SWIFT.read_text(), re.S).group(1)
    return re.findall(r'"([^"]*)"', block)


def test_demo_uses_the_app_hostile_speech_list():
    swift = swift_speech_patterns()
    assert len(swift) > 800
    assert run_js("console.log(JSON.stringify(V.SPEECH_PATTERNS))") == swift
    assert run_js("console.log(JSON.stringify(V.BENIGN_PHRASES))") == swift_string_list("benignPhrases")
    assert run_js("console.log(JSON.stringify(V.NEGATION_PHRASES))") == swift_string_list("negationPhrases")


def test_hostile_phrases_match_like_the_app():
    got = run_js(
        "const t = ['gand maar dunga','chalogi kya','bahan ke loade','gadhe','time pass',"
        "'I would never hurt you','I will see you at the bus stop'];"
        "console.log(JSON.stringify(t.map(x => { const m = V.matchSpeech(x); return m && [m.category, m.severity]; })))"
    )
    assert got == [["threat", 1], ["proposition", 0.7], ["anger", 0.7], ["anger", 0.4], None, ["threat", 0.3], None]


def test_strong_hostile_speech_listens_then_asks():
    got = scenario(
        "s.start(); const r = s.hear('gand maar dunga', 0); out.push(r.rule, r.label, r.asks, s.state);"
        "s.tick(6); out.push(s.state);"
    )
    assert got["out"] == ["hostile speech", "Threatening words", True, "listening", "asking"]
    assert got["said"] == ["Are you safe?"]


def test_medium_hostile_speech_only_warns_and_weak_is_ignored():
    got = scenario(
        "s.start(); const a = s.hear('chutiya', 0); out.push(a.rule, a.asks, s.state);"
        "const b = s.hear('gadhe', 1); out.push(b.rule, s.state);"
    )
    assert got["out"] == ["hostile speech", False, "monitoring", "none", "monitoring"]


def test_muse_verdict_works_like_the_app():
    got = scenario(
        "s.start(); const hi = s.judged({muse:'ok', severity:'high', categories:['proposition'], reason:'r'}, 0);"
        "out.push(hi.label, hi.severity, hi.asks, s.state);"
        "const s2 = new V.Session(); s2.start();"
        "const med = s2.judged({muse:'ok', severity:'medium', categories:[], reason:'r'}, 0); out.push(med.label, med.asks, s2.state);"
        "const low = s2.judged({muse:'ok', severity:'low', categories:['anger'], reason:'r'}, 0); out.push(low.rule);"
        "out.push(s2.judged({muse:'key not set'}, 0).rule);"
    )
    assert got["out"] == [
        "Unwanted advances", 0.9, True, "listening",
        "Abusive or angry language", False, "monitoring",
        "none", "none",
    ]


def test_voice_judge_says_key_not_set_without_a_key(monkeypatch):
    monkeypatch.setattr(main, "SETTINGS", dataclasses.replace(main.SETTINGS, meta_model_api_key=""))
    response = client.post("/voice/judge", json={"text": "kahin bahar chalogi"})
    assert response.status_code == 200 and response.json() == {"muse": "key not set"}
    page = client.get("/voice").text
    assert "Muse: key not set" in page and "const MUSE_ON = false;" in page and "__MUSE" not in page


def test_voice_judge_returns_the_muse_verdict_and_is_rate_limited(monkeypatch):
    monkeypatch.setattr(main, "SETTINGS", dataclasses.replace(main.SETTINGS, meta_model_api_key="test"))
    monkeypatch.setattr(main, "_voice_judge_limiters", {})
    seen = []

    def fake_verify(snippet, on_device):
        seen.append(snippet)
        return {"severity": "medium", "categories": ["proposition"], "directed_at_wearer": True,
                "reason": "Asks her to go out.", "names": [{"name": "X", "confidence": 1}]}, 0.2

    monkeypatch.setattr(main._muse_client, "verify_speech", fake_verify)
    body = client.post("/voice/judge", json={"text": "  kahin   bahar chalogi "}).json()
    assert body["muse"] == "ok" and body["severity"] == "medium" and body["categories"] == ["proposition"]
    assert "names" not in body and seen == ["kahin bahar chalogi"]
    page = client.get("/voice").text
    assert "const MUSE_ON = true;" in page and "Muse Spark also judges" in page
    codes = [client.post("/voice/judge", json={"text": "hello"}).status_code for _ in range(12)]
    assert codes.count(429) >= 1
    assert client.post("/voice/judge", json={"text": ""}).status_code == 422


def test_voice_judge_reports_muse_failure(monkeypatch):
    monkeypatch.setattr(main, "SETTINGS", dataclasses.replace(main.SETTINGS, meta_model_api_key="test"))
    monkeypatch.setattr(main, "_voice_judge_limiters", {})

    def boom(snippet, on_device):
        raise main.MuseError("down")

    monkeypatch.setattr(main._muse_client, "verify_speech", boom)
    response = client.post("/voice/judge", json={"text": "hello"})
    assert response.status_code == 503 and "unavailable" in response.json()["detail"]
