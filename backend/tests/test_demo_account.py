import pytest
from fastapi.testclient import TestClient

from app import demo, main
from app.incidents import IncidentStore
from app.links import GuardianStore, OwnerLinks, normalize_code
from app.storage import LocalEvidence

NOW = 1_800_000_000.0


@pytest.fixture
def api(tmp_path, monkeypatch):
    incidents = IncidentStore(path=str(tmp_path / "incidents.json"))
    guardians = GuardianStore(str(tmp_path / "guardians.json"))
    owners = OwnerLinks(str(tmp_path / "owners.json"))
    evidence = LocalEvidence(tmp_path / "evidence")
    monkeypatch.setattr(main, "get_incidents", lambda: incidents)
    monkeypatch.setattr(main, "get_guardians", lambda: guardians)
    monkeypatch.setattr(main, "get_owner_links", lambda: owners)
    monkeypatch.setattr(main, "get_evidence", lambda: evidence)
    monkeypatch.setattr(main, "_guardian_fail_limiters", {})
    demo.seed(incidents, guardians, evidence, NOW)
    client = TestClient(main.app)
    client.stores = incidents, guardians, evidence
    return client


def listing(api, **params):
    done = api.get("/guardian/api/incidents", params=params, headers={"X-Guardian-Code": demo.DEMO_CODE})
    assert done.status_code == 200, done.text
    return done.json()


def test_sample_code_is_a_valid_guardian_code():
    assert normalize_code(demo.DEMO_CODE) == demo.DEMO_CODE


def test_seeding_twice_adds_nothing(api):
    assert demo.seed(*api.stores, NOW + 5) == 0
    assert listing(api)["total"] == 12


def test_paging_search_and_filters_have_something_to_show(api):
    assert listing(api)["pages"] == 2
    assert listing(api, has="names")["total"] == 2
    assert listing(api, has="plates")["total"] == 3
    assert listing(api, has="gestures")["total"] == 1
    assert listing(api, has="none")["total"] > 0
    assert listing(api, q="rohan")["total"] == 1
    assert {i["wearer_name"] for i in listing(api, per_page=50)["incidents"]} == {demo.DEMO_NAME}


def test_main_sample_has_video_map_evidence_and_screenshot(api):
    first = listing(api, q="rohan")["incidents"][0]
    headers = {"X-Guardian-Code": demo.DEMO_CODE}
    detail = api.get(f"/guardian/api/incidents/{first['id']}", headers=headers).json()
    assert detail["hls"]["segments"] == 6 and len(detail["trail"]) == 12 and detail["transcript_lines"] == 6
    playlist = api.get(detail["hls"]["url"])
    assert playlist.status_code == 200 and "#EXT-X-ENDLIST" in playlist.text
    segment = next(line for line in playlist.text.splitlines() if line.startswith("/guardian/media/"))
    assert api.get(segment).status_code == 200
    shot = next(item for item in detail["items"] if item.get("shot_url"))
    assert api.get(shot["shot_url"]).content[:2] == b"\xff\xd8"


def test_a_wearer_can_never_attach_to_the_sample_code(api):
    incidents = api.stores[0]
    assert main._wearer_code("test safe gard") == ""
    main._link_owner("device-1", demo.DEMO_CODE)
    assert main.get_owner_links().code_of("device-1") == ""
    with pytest.raises(main.HTTPException):
        main._checked_guardian_code(demo.DEMO_CODE)
    started = api.post("/incident/start", json={
        "session": "real-session-1", "wearer_name": "Priya", "contact_codes": [],
        "guardian_code": demo.DEMO_CODE, "test": True,
    })
    assert started.status_code == 200, started.text
    assert incidents.get(started.json()["id"]).guardian_code == ""
    assert "Priya" not in {i["wearer_name"] for i in listing(api, per_page=50)["incidents"]}


def test_sample_hint_only_when_enabled(api, monkeypatch):
    assert demo.DEMO_CODE not in api.get("/guardian").text
    monkeypatch.setattr(main, "_sample_code", lambda: demo.DEMO_CODE)
    for path in ("/guardian", "/voice"):
        page = api.get(path).text
        assert demo.DEMO_CODE in page and "__SAMPLE_ACCOUNT__" not in page
