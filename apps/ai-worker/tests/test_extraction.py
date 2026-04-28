import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app


@pytest.mark.asyncio
async def test_health_returns_200():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


@pytest.mark.asyncio
async def test_extract_without_api_key_returns_partial(monkeypatch):
    """Without ANTHROPIC_API_KEY the worker returns a partial result, not an error."""
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post(
            "/extract",
            json={
                "media_id": "00000000-0000-0000-0000-000000000001",
                "source_url": "https://www.instagram.com/reel/ABC123def/",
                "source": "instagram",
                "caption": "Weekend in Goa 🌴 anjuna vagator",
                "title": None,
                "author_username": None,
                "ocr_lines": ["vagator beach", "sunset point"],
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "partial"
    assert body["candidates"] == []
    assert body["input_hash"] != ""
    assert body["media_id"] == "00000000-0000-0000-0000-000000000001"


@pytest.mark.asyncio
async def test_extract_input_hash_is_deterministic(monkeypatch):
    """Same inputs must always produce the same input_hash."""
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    payload = {
        "media_id": "00000000-0000-0000-0000-000000000002",
        "source_url": "https://www.youtube.com/shorts/dQw4w9WgXcQ",
        "source": "youtube",
        "caption": "Rick roll",
        "title": "Never Gonna Give You Up",
        "author_username": "RickAstley",
        "ocr_lines": [],
    }

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r1 = await client.post("/extract", json=payload)
        r2 = await client.post("/extract", json=payload)

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["input_hash"] == r2.json()["input_hash"]
