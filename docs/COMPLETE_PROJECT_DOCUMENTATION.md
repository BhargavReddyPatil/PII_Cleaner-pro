# PII Cleaner - Complete Project Documentation

## Table of Contents
1. [Project Specification](#project-specification)
2. [Architecture & Design](#architecture--design)
3. [Implementation Details](#implementation-details)
4. [Analysis Page Features](#analysis-page-features)
5. [API Specification](#api-specification)
6. [Security Guidelines](#security-guidelines)
7. [Development Workflow](#development-workflow)
8. [Testing & Verification](#testing--verification)
9. [Deployment Guide](#deployment-guide)
10. [Troubleshooting](#troubleshooting)

---

# Project Specification

## 1. Problem Statement
**One-line:** Develop a privacy tool that automatically detects, validates, and de-identifies Indian PII data in text/CSV files while generating comprehensive audit reports.

## 2. Project Summary
- **Detection:** Scan uploaded files (CSV/TXT) for Indian PII using regex patterns and validation algorithms
- **Validation:** Apply format checks (Luhn for cards, Verhoeff for Aadhaar) to minimize false positives
- **De-identification:** Transform sensitive data using masking, pseudonymization, or domain-only methods
- **Reporting:** Generate JSON audit reports with confidence scores, match locations, and transformation mappings

## 3. Target Users & Use Cases
1. **Data Engineers:** Cleaning datasets before analytics pipelines - "I need to sanitize customer data exports before sharing with ML team"
2. **Compliance Teams:** Auditing data stores for PII exposure - "I need to identify all PII in our legacy CSV dumps for GDPR compliance"
3. **Security Researchers:** Testing systems for PII leakage - "I want to validate that our log scrubbing removes all sensitive data"

## 4. MVP Success Criteria
- **Accuracy:** >95% precision on valid Indian PII formats (measured against test dataset)
- **Performance:** Process 10MB files in <30 seconds end-to-end
- **Completeness:** Detect all 5 PII types (Aadhaar, PAN, Credit Card, Email, Phone) with confidence scoring
- **Usability:** Single-click upload → download with progress tracking

## 5. Supported PII Types & Validation Rules

### Aadhaar Number (12 digits)
```regex
\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b
```
- **Validation:** Verhoeff checksum
- **Confidence:** 0.9 if passes Verhoeff, 0.6 if format-only

### PAN Card (10 characters)
```regex
\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b
```
- **Validation:** Structure check only (5 letters + 4 digits + 1 letter)
- **Confidence:** 0.85 if exact format match

### Credit Card (13-19 digits)
```regex
\b(?:\d{4}[-\s]?){3}\d{1,7}\b
```
- **Validation:** Luhn algorithm
- **Confidence:** 0.95 if passes Luhn, 0.4 if format-only

### Email Address
```regex
\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b
```
- **Validation:** Basic format + domain existence check

### Phone Number
```regex
\b(?:\+91|0)?[6-9]\d{9}\b
```
- **Validation:** ITU-T E.164 format for Indian numbers
- **Confidence:** 0.82 for valid format

---

# Architecture & Design

## System Architecture

### Component Overview
```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   React SPA     │    │   FastAPI        │    │  File System    │
│                 │    │                  │    │                 │
│ ┌─────────────┐ │    │ ┌──────────────┐ │    │ ┌─────────────┐ │
│ │ Upload Page │ │────│ │ Upload API   │ │────│ │ ./uploads/  │ │
│ │ Results UI  │ │    │ │ PII Engine   │ │    │ │ ./reports/  │ │
│ │ Analysis UI │ │    │ │ De-ID Module │ │    │ │ ./originals/│ │
│ │ Download UI │ │    │ │ File Handler │ │    │ └─────────────┘ │
│ └─────────────┘ │    │ └──────────────┘ │    └─────────────────┘
└─────────────────┘    └──────────────────┘              
```

### Component Responsibilities

**Frontend (React + TypeScript + Vite)**
- **UploadPage**: File selection, options form, progress tracking
- **ResultsPage**: PII summary display, confidence metrics, simplified table
- **AnalysisPage**: Comprehensive analytics dashboard with KPI metrics
- **DownloadInterface**: Enhanced CSV and instant PDF generation
- **API Client**: Type-safe HTTP client with error handling

**Backend (FastAPI)**
- **main.py**: Application entry point with CORS configuration
- **api.py**: All API endpoints for upload, scan, results, download
- **detectors.py**: Core PII detection logic with regex patterns
- **deid.py**: Anonymization methods (masking, pseudonymization)
- **models.py**: Data models and validation schemas
- **storage.py**: File handling and upload management

**Detection Engine**
- **Individual Detectors**: Aadhaar, PAN, Credit Card, Email, Phone
- **Validation Algorithms**: Luhn, Verhoeff checksum implementations
- **Confidence Scoring**: Multi-factor scoring system

## Data Flow Architecture

### 1. Upload Flow
```
User Upload → File Validation → Storage → PII Scanning → Result Generation
```

### 2. Processing Pipeline
```
CSV/TXT Input → Row-by-Row Scan → PII Detection → Validation → Confidence Scoring → Anonymization → Report Generation
```

### 3. Result Retrieval
```
Job ID → Fetch Results → Display Analysis → Generate Downloads (CSV/PDF)
```

---

# Implementation Details

## Analysis Page Features

### ✅ **COMPLETED IMPLEMENTATION**

I have successfully created the Analysis page at `/analysis/:jobId` with all the requested specifications and updated it to match the Results page layout with comprehensive KPI metrics.

### 🎯 **Core Features Implemented**

#### **1. Data Source and Filtering**
- ✅ Fetches data from `GET /api/result/{jobId}`
- ✅ Reads `result.piiMatches` for PII match data
- ✅ Derives selected types from the actual scan result types
- ✅ Uses single de-identification method from first match's `deidMethod`
- ✅ **Confidence threshold slider (default 0.7)** - same as Results page
- ✅ Excludes matches below threshold from TP/FP tallies

#### **2. Validation Logic (TP/FP Classification)**
- ✅ **CREDIT_CARD**: Luhn algorithm validation
- ✅ **AADHAAR**: 12 digits + Verhoeff checksum validation  
- ✅ **PAN**: Strict regex `^[A-Z]{5}[0-9]{4}[A-Z]$`
- ✅ **EMAIL**: Standard email format validation
- ✅ **PHONE**: Indian phone pattern `(optional +91/0) then [6-9]\d{9}`
- ✅ TP = confidence ≥ threshold AND validator passes
- ✅ FP = confidence < threshold OR validator fails

#### **3. Simplified KPI Metrics** (Top 6 + Median Confidence)
**Top Row (6 main cards):**
- ✅ **Overall TP** - Green badge
- ✅ **Overall FP** - Red badge  
- ✅ **TP Rate** - Blue badge (TP / Total) %
- ✅ **FP Rate** - Purple badge (FP / Total) %
- ✅ **Accuracy Score** - Orange badge (based on fixed threshold 0.7)
- ✅ **Avg Confidence** - Indigo badge (mean confidence)

**Bottom Row (1 additional card):**
- ✅ **Median Confidence** - Yellow badge

#### **4. Fixed Threshold Configuration**
- ✅ **Confidence threshold**: Fixed at 0.7 (same as Results page)
- ✅ **No user control**: Threshold slider removed - uses same default as Results page
- ✅ **Consistent behavior**: Same classification logic as Results page

#### **5. Charts (Recharts)**
- ✅ **Stacked Bar Chart**: "TP/FP by Type" - X=type, series=[TP, FP] with green/blue colors
- ✅ **Line Chart**: "Confidence Distribution" - X=confidence ranges, Y=match count
- ✅ **Pie Chart**: "PII Type Distribution" - Shows percentage breakdown of detected types

## Results Page Enhancements

### Enhanced Download Features
- **Fast PDF Generation**: Instant data-driven PDF creation (no image capture)
- **Comprehensive CSV Export**: Includes all analysis statistics and detailed match data
- **Simplified Table Structure**: 6 columns only (First Name, Last Name, De-identified Value, Method, Validation, Confidence)

### Table Simplification
- **Removed Columns**: "Original Value", "Type" 
- **Kept Columns**: First Name, Last Name, De-identified Value, Method, Validation, Confidence
- **Updated Footer**: Reflects new column structure

---

# API Specification

## Core Endpoints

### Upload API
```
POST /api/upload
Content-Type: multipart/form-data

Request:
- file: CSV/TXT file
- config: JSON configuration object

Response:
{
  "jobId": "uuid",
  "status": "processing",
  "message": "File uploaded successfully"
}
```

### Results API
```
GET /api/result/{jobId}

Response:
{
  "jobId": "uuid",
  "status": "completed",
  "summary": {
    "totalMatches": 150,
    "truePositives": 120,
    "falsePositives": 30,
    "accuracy": 80.0
  },
  "piiMatches": [
    {
      "type": "AADHAAR",
      "originalValue": "987654321098",
      "deidValue": "ANON_AADHAAR_001",
      "confidence": 0.93,
      "validationStatus": "VALID",
      "deidMethod": "pseudonymization"
    }
  ]
}
```

### Download API
```
GET /api/download/{jobId}/deid
GET /api/download/{jobId}/report

Response: File stream with appropriate headers
```

---

# Security Guidelines

## Data Protection Standards
- **File Storage**: Temporary storage with automatic cleanup
- **Access Control**: Job-based access with UUID security
- **Data Encryption**: In-transit and at-rest protection
- **Audit Logging**: Complete access and operation tracking

## Privacy Compliance
- **Data Minimization**: Process only necessary data
- **Purpose Limitation**: Use data only for anonymization
- **Retention Policy**: Automatic cleanup after processing
- **Consent Management**: Clear user consent for processing

## API Security
- **CORS Configuration**: Restricted origin access
- **Input Validation**: Comprehensive file and data validation
- **Error Handling**: No sensitive data exposure in errors
- **Rate Limiting**: Protection against abuse

---

# Development Workflow

## Project Structure
```
PII-Cleaner/
├── frontend/                 # React application
│   ├── src/
│   │   ├── pages/           # Main pages (Upload, Results, Analysis)
│   │   ├── components/      # Reusable UI components
│   │   ├── services/        # API client and utilities
│   │   └── types/           # TypeScript type definitions
│   ├── package.json         # Dependencies and scripts
│   └── vite.config.ts       # Build configuration
├── backend/                 # FastAPI application
│   ├── app/
│   │   ├── main.py         # Application entry point
│   │   ├── api.py          # All API endpoints
│   │   ├── detectors.py    # PII detection logic
│   │   ├── deid.py         # Anonymization methods
│   │   ├── models.py       # Data models
│   │   └── tests/          # Unit tests
│   ├── requirements.txt    # Python dependencies
│   └── uploads/            # File storage directory
├── docs/                   # All documentation files
└── README.md              # Main project documentation
```

## Development Setup
1. **Backend Setup**: Python virtual environment, FastAPI with uvicorn
2. **Frontend Setup**: Node.js with Vite development server
3. **Environment Variables**: Configuration for CORS, file paths, secrets
4. **Testing**: Unit tests for detectors and validation algorithms

---

# Testing & Verification

## Testing Strategy
- **Unit Tests**: Individual detector and validator testing
- **Integration Tests**: End-to-end API workflow testing
- **Performance Tests**: Large file processing validation
- **Accuracy Tests**: Known dataset validation for precision/recall

## Quality Assurance
- **Code Coverage**: >90% for core detection logic
- **Performance Benchmarks**: File processing speed requirements
- **Security Testing**: Input validation and error handling
- **User Acceptance**: UI/UX validation with target users

---

# Deployment Guide

## Development Deployment
```bash
# Backend (Port 8085)
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8085 --reload

# Frontend (Port 3000)
cd frontend
npm run dev
```

## Production Deployment
```bash
# Backend with production settings
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8085

# Frontend build and serve
cd frontend
npm run build
npm run preview
```

## Environment Configuration
- **CORS Origins**: Configure allowed frontend URLs
- **File Upload**: Set maximum file size and allowed types
- **Storage**: Configure upload and temporary file directories
- **Security**: Set HMAC secrets and API keys

---

# Features & Enhancements

## Current Features
- **Multi-format Upload**: CSV and TXT file support
- **5 PII Types**: Aadhaar, PAN, Credit Card, Email, Phone detection
- **Advanced Validation**: Luhn and Verhoeff algorithm implementation
- **Multiple Anonymization**: Masking, pseudonymization, domain-only
- **Comprehensive Analysis**: KPI dashboard with charts and metrics
- **Enhanced Downloads**: Fast PDF generation and comprehensive CSV export
- **Simplified UI**: Clean table structure with essential columns

## Recent Enhancements
- **PDF Generation**: Optimized from 10+ seconds to instant generation
- **CSV Export**: Now includes comprehensive analysis data matching analysis page
- **Table Simplification**: Removed original value column for better UX
- **Terminology**: Updated from "mask" to "anonymize" throughout UI
- **Accuracy Calculation**: Consistent TP_count / total_matches * 100 formula

## Performance Optimizations
- **PDF Generation**: Replaced html2canvas with pure data-driven approach
- **CSV Enhancement**: Added summary statistics, confidence distribution, PII type breakdown
- **Server Deployment**: Optimized backend on port 8085, frontend on port 3000
- **File Processing**: Efficient row-by-row scanning with context awareness

---

# Implementation Notes

## Key Technical Decisions
1. **No Database**: File-based storage for simplicity and deployment ease
2. **UUID Job IDs**: Secure job identification without sequential IDs
3. **Confidence Thresholds**: Fixed at 0.7 for consistency across pages
4. **Validation Algorithms**: Industry-standard Luhn and Verhoeff implementations
5. **Data-Driven PDF**: Eliminated image capture for instant generation

## Code Quality Standards
- **TypeScript**: Type safety throughout frontend
- **Error Handling**: Comprehensive error boundaries and validation
- **Code Reuse**: Shared validation logic between frontend and backend
- **Documentation**: Inline comments and comprehensive API documentation

## Future Considerations
- **Scalability**: Current design handles moderate file sizes efficiently
- **Security**: Production deployment should include additional security layers
- **Performance**: Large file processing could benefit from streaming approaches
- **Integration**: API designed for easy integration with existing systems

---

# Troubleshooting

## Common Issues

### Server Connection Problems
- **Check Ports**: Backend (8085), Frontend (3000)
- **CORS Errors**: Verify allowed origins in backend configuration
- **File Upload**: Check file size limits and allowed formats

### Performance Issues
- **Large Files**: Consider breaking into smaller chunks
- **PDF Generation**: New optimized approach should be instant
- **Memory Usage**: Monitor for large file processing

### Accuracy Issues
- **False Positives**: Review confidence thresholds and validation logic
- **False Negatives**: Check regex patterns and context detection
- **Validation Errors**: Verify Luhn and Verhoeff algorithm implementations

## Development Environment
- **Python Version**: Ensure compatible Python version (3.8+)
- **Node Version**: Use compatible Node.js version (16+)
- **Dependencies**: Keep requirements.txt and package.json updated
- **Environment Variables**: Verify all required environment variables are set

---

*Last Updated: September 1, 2025*
*Project: PII Cleaner - Comprehensive Privacy Tool*
