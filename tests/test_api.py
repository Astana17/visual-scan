from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import create_app


def client_for(tmp_path: Path) -> TestClient:
    return TestClient(create_app(tmp_path / "scans.json"))


def test_health_reports_status(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    response = client_for(tmp_path).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "openai_configured": False}


def test_process_persists_offline_analysis(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    client = client_for(tmp_path)
    response = client.post(
        "/api/process",
        json={
            "filename": "invoice.png",
            "text": "INVOICE 2048. Bill to Northwind. Amount due $1,240.50 by 2026-09-01.",
        },
    )
    assert response.status_code == 201
    document = response.json()
    assert document["classification"] == "Invoice"
    assert "$1,240.50" in document["amounts"]
    assert "2026-09-01" in document["dates"]
    assert document["analysis_source"] == "offline"

    history = client.get("/api/documents").json()
    assert history["count"] == 1
    assert history["documents"][0]["id"] == document["id"]


def test_rejects_blank_text(tmp_path):
    response = client_for(tmp_path).post("/api/process", json={"filename": "blank.png", "text": "  "})
    assert response.status_code == 422


def test_delete_document(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    client = client_for(tmp_path)
    created = client.post(
        "/api/process",
        json={"filename": "note.jpg", "text": "Reminder note: prepare the quarterly meeting agenda."},
    ).json()
    assert client.delete(f"/api/documents/{created['id']}").status_code == 204
    assert client.get("/api/documents").json()["count"] == 0
    assert client.delete(f"/api/documents/{created['id']}").status_code == 404

