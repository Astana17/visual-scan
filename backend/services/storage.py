from __future__ import annotations

import json
import threading
from pathlib import Path

from backend.models.document import DocumentRecord


class ScanStore:
    """Small, thread-safe JSON store suitable for a local demo."""

    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.Lock()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            self.path.write_text("[]\n", encoding="utf-8")

    def list(self) -> list[DocumentRecord]:
        with self._lock:
            return self._read()

    def add(self, record: DocumentRecord) -> DocumentRecord:
        with self._lock:
            records = self._read()
            records.insert(0, record)
            self._write(records)
        return record

    def delete(self, document_id: str) -> bool:
        with self._lock:
            records = self._read()
            filtered = [record for record in records if record.id != document_id]
            if len(filtered) == len(records):
                return False
            self._write(filtered)
            return True

    def _read(self) -> list[DocumentRecord]:
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8"))
            return [DocumentRecord.model_validate(item) for item in payload]
        except (json.JSONDecodeError, OSError, ValueError) as exc:
            raise RuntimeError("The scan store could not be read") from exc

    def _write(self, records: list[DocumentRecord]) -> None:
        temporary = self.path.with_suffix(".tmp")
        payload = [record.model_dump(mode="json") for record in records]
        temporary.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        temporary.replace(self.path)
