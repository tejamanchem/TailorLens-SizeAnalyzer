from fastapi.testclient import TestClient

from cv_worker.config import settings
from cv_worker.main import app

client = TestClient(app)
HEADERS = {"X-Internal-API-Key": settings.internal_api_key}


def test_health() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["mode"] == "mock"


def test_analyze_rejects_unauthorized() -> None:
    res = client.post(
        "/internal/v1/analyze",
        json={"scanId": "s1", "profileId": "p1", "sizingBlock": "male"},
    )
    assert res.status_code == 401


def test_analyze_returns_height_anchored_metrics() -> None:
    res = client.post(
        "/internal/v1/analyze",
        headers=HEADERS,
        json={
            "scanId": "scan-123",
            "profileId": "prof-1",
            "sizingBlock": "male",
            "heightAnchorCm": 180.0,
            "frontObjectKey": "scans/u1/scan-123/front.jpg",
            "sideObjectKey": "scans/u1/scan-123/side.jpg",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["scaleSource"] == "height_anchor"
    assert body["overallConfidenceBand"] == "high"
    assert len(body["measurements"]) == 10
    assert len(body["events"]) == 3
    assert body["photosDeletedAt"]


def test_analyze_penalizes_baggy_and_missing_height() -> None:
    res = client.post(
        "/internal/v1/analyze",
        headers=HEADERS,
        json={
            "scanId": "scan-456",
            "profileId": "prof-2",
            "sizingBlock": "female",
            "captureWarnings": ["baggy_clothing"],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["scaleSource"] == "population_prior"
    assert body["overallConfidenceBand"] in ("medium", "low")
