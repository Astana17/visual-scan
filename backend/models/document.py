from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


DocumentCategory = Literal[
    "Invoice",
    "Receipt",
    "Contract",
    "Letter",
    "Form",
    "Note",
    "Report",
    "Other",
]


class DocumentCreate(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    text: str = Field(min_length=1, max_length=100_000)

    @field_validator("filename", "text")
    @classmethod
    def strip_nonempty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value


class DocumentAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classification: DocumentCategory
    summary: str = Field(min_length=1, max_length=1200)
    tags: list[str] = Field(default_factory=list, max_length=8)
    dates: list[str] = Field(default_factory=list, max_length=10)
    amounts: list[str] = Field(default_factory=list, max_length=10)


class DocumentRecord(DocumentAnalysis):
    id: str
    filename: str
    scanned_at: datetime
    text: str
    analysis_source: Literal["openai", "offline"] = "offline"


class DocumentList(BaseModel):
    documents: list[DocumentRecord]
    count: int


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    openai_configured: bool

