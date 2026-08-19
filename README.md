# Visual Scan

Visual Scan is a full-stack document scanner that turns an uploaded photo or camera capture into editable text, classifies the document, summarizes it, extracts key details, and saves the result in a searchable scan history.

The browser performs OCR with Tesseract.js, so document images remain on the device. The reviewed text is sent to a FastAPI backend for structured analysis through OpenAI. If no API key is configured, a deterministic offline analyzer keeps the complete workflow usable for development and demos.

## Application preview

### Main window

The main scanner workspace keeps document capture and editable OCR output side by side. Users can upload an image, use a camera, adjust the document, and then review the extracted text before analysis.

![Visual Scan main window with document upload and extracted-text panels](docs/screenshots/main-window.png)

### OCR example

After an image is prepared, browser-based OCR extracts its text into an editable field. This example also shows the grayscale enhancement applied to the source image; OCR itself does not require an OpenAI API key.

![Visual Scan extracting editable text from a grayscale document image](docs/screenshots/ocr-example.png)

## Features

- Drag-and-drop upload and mobile-friendly camera capture
- Canvas preview with 90° rotation, grayscale, high-contrast thresholding, cropping, and reset
- In-browser English OCR with live progress feedback
- Editable extracted text with copy and character-count tools
- Structured document classification, summary, tags, dates, and amounts
- OpenAI structured output with a safe offline fallback
- JSON persistence with atomic writes
- Searchable and filterable scan history, detail view, sorting, and deletion
- Responsive, accessible Vanilla JavaScript interface
- Interactive OpenAPI documentation and automated API tests

## Project structure

```text
visual-scan/
├── backend/
│   ├── main.py                 # FastAPI application and static file hosting
│   ├── models/document.py      # Pydantic API and storage models
│   ├── routes/ai.py            # Analysis and save endpoint
│   ├── routes/ocr.py           # Scan history endpoints
│   ├── services/analysis.py    # OpenAI and offline analysis
│   ├── services/storage.py     # Thread-safe JSON persistence
│   └── logs/scans.json         # Saved scan records
├── frontend/
│   ├── index.html              # Scanner and history views
│   ├── styles.css              # Responsive application styles
│   ├── app.js                  # UI, OCR, camera, and API integration
│   └── utils/imageUtils.js     # Canvas image editor
├── public/sample-docs/         # Demonstration document image
├── tests/test_api.py           # Backend tests
├── .env.example
└── requirements.txt
```

## Local setup

Requirements: Python 3.10+ and a modern browser. Internet access is needed on first use to load Tesseract.js and its English language data from the CDN.

```bash
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
cp .env.example .env
uvicorn backend.main:app --reload
```

Open [http://localhost:8000](http://localhost:8000). The FastAPI documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs).

### OpenAI configuration

Add a server-side API key to `.env`—never put it in frontend code:

```dotenv
OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gpt-4o-mini
REQUIRE_OPENAI=false
```

The backend uses the Responses API with a Pydantic schema, so the classification and extracted fields are validated before storage. `OPENAI_MODEL` can be changed to another model that supports structured output. With `REQUIRE_OPENAI=false`, missing credentials or a transient API error invokes offline analysis. Set it to `true` when an OpenAI response must be required; API failures then return HTTP 502 without saving a partial record.

## Usage

1. Open **Scan document** and drop an image, choose a local file, or capture a photo.
2. Rotate, crop, or preprocess the image. High contrast often helps faint receipts; grayscale helps colored paper.
3. Select **Extract text from image** and wait for OCR to finish.
4. Correct any OCR mistakes in the editable text area.
5. Select **Analyze & save document** to classify, summarize, and extract details.
6. Open **Scan history** to search, filter, sort, review, or delete saved scans.

Try the included image at `public/sample-docs/sample-invoice.jpg`.

## API

All API errors use FastAPI's standard `{ "detail": ... }` JSON structure. Dates are ISO 8601 UTC timestamps.

### `GET /api/health`

Checks service availability and whether an OpenAI key is configured.

```json
{
  "status": "ok",
  "openai_configured": false
}
```

### `POST /api/process`

Analyzes and saves reviewed OCR text.

Request:

```json
{
  "filename": "invoice-2048.jpg",
  "text": "INVOICE 2048. Bill to Northwind. Amount due $1,240.50 by 2026-09-01."
}
```

Response (`201 Created`):

```json
{
  "classification": "Invoice",
  "summary": "Invoice 2048 bills Northwind for $1,240.50, due September 1, 2026.",
  "tags": ["invoice", "northwind", "amount"],
  "dates": ["2026-09-01"],
  "amounts": ["$1,240.50"],
  "id": "2f016d1a-83a2-4b16-8360-cc78a17f51e8",
  "filename": "invoice-2048.jpg",
  "scanned_at": "2026-08-17T12:00:00Z",
  "text": "INVOICE 2048. Bill to Northwind. Amount due $1,240.50 by 2026-09-01.",
  "analysis_source": "openai"
}
```

Validation failures return `422`; a required but unavailable AI service returns `502`.

### `GET /api/documents`

Returns saved scans newest first.

```json
{
  "documents": ["DocumentRecord objects as shown above"],
  "count": 1
}
```

### `DELETE /api/documents/{document_id}`

Deletes a scan and returns `204 No Content`. An unknown ID returns `404`.

## Tests

```bash
pytest -q
```

The suite verifies health reporting, validation, offline classification and field extraction, persistence, listing, and deletion.

## Bonus features

This implementation includes camera capture, structured extraction of tags/dates/amounts, graceful offline analysis, atomic JSON storage, delete/detail actions, search/filter/sort controls, and a bundled sample document. Server-side image OCR is intentionally omitted because client-side OCR preserves image privacy and avoids uploading large files.

## Deployment

The FastAPI process serves both the API and frontend, so a single service is sufficient:

```bash
uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}
```

Configure `OPENAI_API_KEY` in the hosting provider's secret manager and persist `backend/logs/` with a mounted volume. For multi-instance or production deployments, replace the JSON store with a database. Tesseract assets and Google Fonts are CDN-hosted; self-host them if the deployment requires a strict content security policy or offline operation.
