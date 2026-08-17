from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, status

from backend.models.document import DocumentCreate, DocumentRecord
from backend.services.analysis import analyze_document

router = APIRouter(prefix="/api", tags=["analysis"])


@router.post("/process", response_model=DocumentRecord, status_code=status.HTTP_201_CREATED)
def process_document(payload: DocumentCreate, request: Request) -> DocumentRecord:
    try:
        analysis, source = analyze_document(payload.text)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI analysis is temporarily unavailable. Try again shortly.",
        ) from exc

    record = DocumentRecord(
        id=str(uuid4()),
        filename=payload.filename,
        text=payload.text,
        scanned_at=datetime.now(timezone.utc),
        analysis_source=source,
        **analysis.model_dump(),
    )
    return request.app.state.store.add(record)

