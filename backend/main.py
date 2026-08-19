from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.models.document import HealthResponse
from backend.routes import ai, ocr
from backend.services.storage import ScanStore

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")


def create_app(store_path: Path | None = None) -> FastAPI:
    app = FastAPI(
        title="Visual Scan API",
        version="1.0.0",
        description="OCR document analysis and scan history API.",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:8000", "http://127.0.0.1:8000"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.store = ScanStore(store_path or ROOT / "backend" / "logs" / "scans.json")
    app.include_router(ai.router)
    app.include_router(ocr.router)

    @app.get("/api/health", response_model=HealthResponse, tags=["system"])
    def health() -> HealthResponse:
        return HealthResponse(openai_configured=bool(os.getenv("OPENAI_API_KEY", "").strip()))

    app.mount("/sample-docs", StaticFiles(directory=ROOT / "public" / "sample-docs"), name="samples")
    app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
    return app


app = create_app()

