from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import create_app
from backend.services import analysis


def client_for(tmp_path: Path) -> TestClient:
    return TestClient(create_app(tmp_path / "scans.json"))


def test_health_reports_status(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    response = client_for(tmp_path).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "openai_configured": False}


def test_process_persists_offline_analysis(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setenv("REQUIRE_OPENAI", "false")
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
    monkeypatch.setenv("REQUIRE_OPENAI", "false")
    client = client_for(tmp_path)
    created = client.post(
        "/api/process",
        json={"filename": "note.jpg", "text": "Reminder note: prepare the quarterly meeting agenda."},
    ).json()
    assert client.delete(f"/api/documents/{created['id']}").status_code == 204
    assert client.get("/api/documents").json()["count"] == 0
    assert client.delete(f"/api/documents/{created['id']}").status_code == 404


def test_multilingual_receipt_analysis_extracts_local_fields(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setenv("REQUIRE_OPENAI", "false")
    response = client_for(tmp_path).post(
        "/api/process",
        json={
            "filename": "receipt.jpg",
            "text": """ТОО «Витайм»
Чек №1542604
САТУ/ПРОДАЖА №47
Маброк Император романов черный ароматизированный чай
Анрайз Клубника со сливками жасыл шай
NTIN:0200149411365 30,600 X 35.00-1071.00
ЖИЫНЫ/ИТОГ -2283.00
ТӨЛЕМАҚЫ КАРТАМЕН/ОПЛАТА КАРТОЙ =2283.00
19,08.2026 17:04:52""",
        },
    )

    assert response.status_code == 201
    document = response.json()
    assert document["classification"] == "Receipt"
    assert document["dates"] == ["19,08.2026"]
    assert document["amounts"][0] == "2283.00"
    assert "ТОО «Витайм»" in document["summary"]
    assert any(tag in document["tags"] for tag in ("витайм", "маброк", "анрайз", "клубника"))


def test_openai_failure_falls_back_when_optional(tmp_path, monkeypatch):
    class UnavailableOpenAI:
        def __init__(self, **_kwargs):
            raise ConnectionError("simulated outage")

    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setenv("REQUIRE_OPENAI", "false")
    monkeypatch.setattr(analysis, "OpenAI", UnavailableOpenAI)
    response = client_for(tmp_path).post(
        "/api/process",
        json={"filename": "note.jpg", "text": "Reminder note: prepare the audit checklist."},
    )

    assert response.status_code == 201
    assert response.json()["analysis_source"] == "offline"


def test_required_openai_without_key_returns_502(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setenv("REQUIRE_OPENAI", "true")
    response = client_for(tmp_path).post(
        "/api/process",
        json={"filename": "note.jpg", "text": "Reminder note: prepare the audit checklist."},
    )

    assert response.status_code == 502
    assert response.json() == {"detail": "AI analysis is temporarily unavailable. Try again shortly."}
