from pathlib import Path

from .incidents import Incident, make_incident_id, make_share_token

DEMO_CODE = "TEST-SAFE-GARD"
DEMO_OWNER = "sample:demo"
DEMO_NAME = "Asha (sample)"
SESSION_PREFIX = "sample-"
ASSETS = Path(__file__).parent / "demo_assets"

_DAY = 86400.0
_START = (12.97630, 77.59290)

_SOS_LINES = [
    (4, "I am walking home from the metro station"),
    (21, "excuse me madam, ek minute, number do na"),
    (38, "Rohan, stop following me"),
    (52, "peeche mat aao, mujhe jaane do"),
    (66, "there is a grey car waiting, plate KA 00 AB 0000"),
    (79, "bachao, help me"),
]


def _trail(started: float, count: int) -> list[dict]:
    return [
        {
            "lat": round(_START[0] + 0.00022 * i, 6),
            "lon": round(_START[1] + 0.00031 * i - 0.00001 * i * i, 6),
            "accuracy": 12.0,
            "ts": started + 8 * i,
        }
        for i in range(count)
    ]


def _item(kind: str, text: str, rating: str, t: float, **extra) -> dict:
    return {"type": kind, "text": text, "rating": rating, "t": t, "count": 1, **extra}


def _plan(now: float) -> list[dict]:
    main = now - 0.1 * _DAY
    live = now - 1.1 * _DAY
    watch = now - 2.2 * _DAY
    plan = [
        {
            "key": "sos-evening", "mode": "sos", "start": main, "length": 96, "points": 12, "media": True,
            "transcript": _SOS_LINES,
            "items": [
                _item("name", "Rohan", "strongly possible", main + 38, source="Rohan, stop following me"),
                _item("plate", "KA 00 AB 0000", "strongly possible", main + 66),
                _item("gesture", "Rude gesture", "possible", main + 47, shot="shot-00001.jpg"),
            ],
        },
        {"key": "live-walk", "mode": "live", "start": live, "length": 240, "points": 18},
        {
            "key": "watch-cab", "mode": "watch", "start": watch, "length": 900, "points": 10,
            "transcript": [(40, "bhaiya Meera ko phone karo"), (95, "gate number two par rokna")],
            "items": [_item("name", "Meera", "possible", watch + 40, source="bhaiya Meera ko phone karo")],
        },
    ]
    for n in range(1, 10):
        start = now - (3 + 3 * n) * _DAY
        entry = {
            "key": f"history-{n}", "mode": ("watch", "sos", "live")[n % 3], "start": start,
            "length": 120 + 30 * n, "points": 6,
        }
        if n % 4 == 0:
            entry["items"] = [_item("plate", f"KA 00 CD {n:04d}", "possible", start + 30)]
        plan.append(entry)
    return plan


def _put_media(evidence, session: str) -> None:
    for asset in sorted(ASSETS.iterdir()):
        if not evidence.exists(session, asset.name):
            evidence.put(session, asset.name, asset.read_bytes())


def seed(incidents, guardians, evidence, now: float) -> int:
    guardians.ensure(DEMO_CODE)
    created = 0
    for entry in _plan(now):
        session = SESSION_PREFIX + entry["key"]
        if entry.get("media"):
            _put_media(evidence, session)
        if session in incidents.known_sessions():
            continue
        start = entry["start"]
        incident = Incident(
            id=make_incident_id(), session=session, wearer_name=DEMO_NAME, contact_codes=[],
            share_token=make_share_token(), test=False, dry_run=True, status="ended",
            mode=entry["mode"], created_at=start, ended_at=start + entry["length"],
            last_seen=start + entry["length"], alerted=True, end_sent=True,
            guardian_code=DEMO_CODE, owner=DEMO_OWNER,
        )
        incident.points.extend(_trail(start, entry["points"]))
        incident.items = sorted((dict(i) for i in entry.get("items", [])), key=lambda i: i["t"])
        incident.transcript = [{"t": start + at, "text": text} for at, text in entry.get("transcript", [])]
        incidents.add(incident)
        created += 1
    return created
