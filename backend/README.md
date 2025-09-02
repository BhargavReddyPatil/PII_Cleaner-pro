# PII Cleaner Backend

FastAPI-based backend service for detecting and de-identifying Personally Identifiable Information (PII) in uploaded files.

## Features

- **PII Detection**: Detects Aadhaar, PAN, Email, Phone numbers, and Credit Cards using regex patterns
- **Validation**: Implements Luhn algorithm for credit card validation and Verhoeff algorithm placeholder for Aadhaar
- **De-identification**: Supports masking, pseudonymization (HMAC-SHA256), and domain-only (for emails)
- **File Processing**: Handles CSV and plain text files
- **Async Processing**: Uses FastAPI's async capabilities for better performance
- **Job Management**: In-memory job store with status tracking

## Quick Start

### 1. Setup Virtual Environment

```bash
cd backend
python -m venv venv

# Windows
venv\Scripts\activate

# Linux/Mac  
source venv/bin/activate
```

### 2. Install Dependencies

```bash
pip install -r requirements.txt
```

### 3. Configure Environment

Copy `.env.example` to `.env` and configure:

```bash
cp app\.env.example .env
```

Edit `.env`:
```
HMAC_SECRET=your-secret-key-change-in-production
UPLOAD_DIR=./uploads
MAX_UPLOAD_MB=10
PORT=8000
DEBUG=true
```

### 4. Run the Server

```bash
cd app
python main.py
```

Or with uvicorn:
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

The API will be available at `http://localhost:8000`

## API Endpoints

### Core Endpoints

- `POST /api/scan` - Upload and scan file for PII
- `GET /api/status/{jobId}` - Get job processing status  
- `GET /api/result/{jobId}` - Get scan results
- `GET /api/download/{jobId}` - Download de-identified file
- `GET /api/download-report/{jobId}` - Download scan report
- `POST /api/save-edits/{jobId}` - Save manual edits to PII matches

### Utility Endpoints

- `GET /health` - Health check
- `GET /api/jobs` - List all jobs
- `DELETE /api/jobs/{jobId}` - Delete job

### Example Usage

Upload and scan a file:

```bash
curl -X POST "http://localhost:8000/api/scan" \
  -F "file=@sample-data/users.csv" \
  -F 'options={"pii_types":["email","pan","phone"],"deidentification_methods":{"email":"domain_only","pan":"mask","phone":"pseudonymize"}}'
```

Get results:
```bash
curl "http://localhost:8000/api/result/{jobId}"
```

## Supported PII Types

1. **Aadhaar Numbers** - `\b(?:\d{4}[\s-]?\d{4}[\s-]?\d{4})\b`
2. **PAN Numbers** - `\b[A-Z]{5}[0-9]{4}[A-Z]\b` (case insensitive)  
3. **Email Addresses** - `\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b`
4. **Phone Numbers** - `\b(?:\+91|0)?[6-9]\d{9}\b` (Indian format)
5. **Credit Cards** - `\b(?:\d[ -]*?){13,19}\b` (validated with Luhn algorithm)

## De-identification Methods

1. **Mask** - Replace with asterisks, showing first/last chars: `AB***EF`
2. **Pseudonymize** - HMAC-SHA256 hash (first 16 chars): `a1b2c3d4e5f6g7h8`
3. **Domain Only** - For emails only: `*@domain.com`

## Testing

Run unit tests:
```bash
pytest app/tests/test_detectors.py -v
```

Run integration tests:  
```bash
pytest app/tests/test_scan_integration.py -v
```

Run all tests:
```bash
pytest -v
```

## File Structure

```
backend/
├── app/
│   ├── main.py              # FastAPI application
│   ├── api.py               # API route handlers
│   ├── models.py            # Pydantic models
│   ├── detectors.py         # PII detection logic
│   ├── deid.py              # De-identification methods
│   ├── storage.py           # File storage operations
│   ├── store.py             # In-memory job store
│   └── tests/
│       ├── test_detectors.py        # Unit tests
│       ├── test_scan_integration.py # Integration tests
│       └── README.md                # Test documentation
├── requirements.txt         # Python dependencies
├── .env.example            # Environment variables template
└── README.md               # This file
```

## Configuration

### Environment Variables

- `HMAC_SECRET` - Secret key for pseudonymization (change in production!)
- `UPLOAD_DIR` - Directory for uploaded files (default: `./uploads`)
- `MAX_UPLOAD_MB` - Maximum file size in MB (default: `10`)
- `PORT` - Server port (default: `8000`)
- `DEBUG` - Enable debug mode (default: `true`)

### File Limits

- Maximum file size: 10MB (configurable)
- Supported formats: CSV, TXT
- CSV files are processed column-wise
- Text files are processed line-wise

## Security Notes

- Change `HMAC_SECRET` in production
- File uploads are size-limited
- All user inputs are validated
- CORS is configured (update origins in production)

## Production Deployment

For production deployment:

1. Set strong `HMAC_SECRET`
2. Configure appropriate CORS origins
3. Use environment-specific `.env` file
4. Consider using a proper database instead of in-memory store
5. Set up proper logging and monitoring
6. Use HTTPS
7. Set `DEBUG=false`

## Docker Support

```dockerfile
# Example Dockerfile
FROM python:3.11-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app/ ./app/
EXPOSE 8000

CMD ["python", "app/main.py"]
```
