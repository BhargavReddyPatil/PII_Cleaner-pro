"""
PII Cleaner API - Route Handlers Module

This module contains all the API endpoint implementations for the PII Cleaner service.
It handles file uploads, PII detection, de-identification, and result management.

Key Endpoints:
- POST /scan: Upload and process files for PII detection
- GET /result/{job_id}: Retrieve scan results and status
- GET /download/{job_id}: Download cleaned/processed files
- GET /download-report/{job_id}: Download analysis reports
- POST /save-edits/{job_id}: Save manual edits to detection results

Technical Details:
- Async/await pattern for non-blocking operations
- Background task processing for large files
- File size validation and security checks
- JSON-based configuration for scan options
- HMAC-based job ID generation for security
"""

import os
import time
import uuid
import json
import asyncio
from typing import List, Dict, Optional

# FastAPI core imports
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.responses import FileResponse, JSONResponse
from pydantic import ValidationError

# Custom application modules
from .models import (
    ScanOptions, ScanResult, ScanSummary, JobStatus, PiiMatch, 
    EditRequest, DeidentificationMethod, ValidationStatus, PiiType
)
from .detectors import detect_file    # PII detection algorithms
from .deid import apply              # De-identification methods
from .storage import (               # File and metadata management
    create_job_directories, write_meta_json, read_meta_json,
    sanitize_filename, replace_pii_in_file
)
from .store import store            # In-memory job store

# Create FastAPI router instance for organizing endpoints
router = APIRouter()

# Configuration constants from environment variables
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))  # Maximum file size limit
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "./uploads")     # Directory for storing uploaded files

@router.post("/scan")
async def scan_file(
    file: UploadFile = File(..., description="CSV or text file to scan for PII"),
    options: str = Form(..., description="JSON string containing scan options: {\"types\": [\"EMAIL\", \"PHONE\", ...], \"method\": \"mask\" or \"pseudonymize\", \"csv\": {\"hasHeader\": true}}")
) -> dict:
    """
    Upload and scan a file for PII (Personally Identifiable Information).
    
    This endpoint handles the core functionality of the application:
    1. Validates uploaded file size and format
    2. Parses scan configuration options
    3. Creates unique job directory for processing
    4. Detects PII using configured detection algorithms
    5. Applies de-identification methods to found PII
    6. Stores results and metadata for later retrieval
    
    Args:
        file (UploadFile): The uploaded file to scan (CSV, TXT, etc.)
        options (str): JSON string containing:
            - types: List of PII types to detect (EMAIL, PHONE, SSN, etc.)
            - method: De-identification method (mask, pseudonymize, anonymize)
            - csv: CSV-specific options (hasHeader, delimiter, etc.)
    
    Returns:
        dict: Job information with status and metadata
        
    Raises:
        HTTPException: 413 if file too large, 400 if invalid options
    """
    # Record processing start time for performance monitoring
    start_time = time.time()
    
    # Read and validate file size to prevent resource exhaustion
    file_content = await file.read()
    file_size_mb = len(file_content) / (1024 * 1024)  # Convert bytes to MB
    
    if file_size_mb > MAX_UPLOAD_MB:
        raise HTTPException(
            status_code=413,  # Payload Too Large
            detail=f"File too large. Maximum size is {MAX_UPLOAD_MB}MB"
        )
    
    # Parse scan options
    try:
        scan_options = ScanOptions.parse_raw(options)
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=f"Invalid scan options: {e}")
    
    # Strict validation: At least one PII type must be selected
    if not scan_options.types or len(scan_options.types) == 0:
        raise HTTPException(status_code=400, detail="At least one PII type must be selected")
    
    # Strict validation: Method must be valid
    if scan_options.method not in [DeidentificationMethod.mask, DeidentificationMethod.pseudonymize]:
        raise HTTPException(status_code=400, detail="Unsupported de-identification method. Use 'mask' or 'pseudonymize'.")
    
    # Generate job ID
    job_id = str(uuid.uuid4())
    
    # Create job directories
    dirs = create_job_directories(job_id, UPLOAD_DIR)
    
    # Save original file
    safe_filename = sanitize_filename(file.filename or "uploaded_file.txt")
    original_file_path = os.path.join(dirs["original_dir"], f"original_{safe_filename}")
    
    with open(original_file_path, "wb") as f:
        f.write(file_content)
    
    # Create job in store
    await store.create_job(job_id)
    await store.update_job_status(job_id, "processing")
    
    try:
        # Read file content for processing
        content = file_content.decode('utf-8')
        
        # Detect PII in the file with strict type filtering
        csv_options = None
        if scan_options.csv:
            csv_options = scan_options.csv.dict()
        
        # Apply single method to all selected types
        deid_methods = {pii_type: scan_options.method for pii_type in scan_options.types}
        
        # Detect only selected types
        matches = detect_file(content, safe_filename, scan_options.types, csv_options, deid_methods)
        
        # Strict filtering: Remove any matches not in selected types
        filtered_matches = [match for match in matches if match.type in scan_options.types]
        
        # Create summary with TP/FP counts
        tp_counts = {}
        fp_counts = {}
        total_counts = {}
        
        for match in filtered_matches:
            type_name = match.type.value
            total_counts[type_name] = total_counts.get(type_name, 0) + 1
            
            if match.validationStatus == ValidationStatus.TP:
                tp_counts[type_name] = tp_counts.get(type_name, 0) + 1
            else:  # FP
                fp_counts[type_name] = fp_counts.get(type_name, 0) + 1
        
        summary = ScanSummary(
            countsByType=total_counts,
            tpByType=tp_counts,
            fpByType=fp_counts,
            totalMatches=len(filtered_matches)
        )
        
        # Create de-identified file
        deidentified_filename = f"deidentified_{safe_filename}"
        deidentified_file_path = os.path.join(dirs["deidentified_dir"], deidentified_filename)
        
        # Replace PII in the file using the filtered matches only
        edits = [
            {
                "original_value": match.original,      # Use original as the search term
                "replacement_value": match.deidentified # Use deidentified as the replacement
            }
            for match in filtered_matches
        ]
        
        await replace_pii_in_file(original_file_path, deidentified_file_path, edits)
        
        # Store metadata
        metadata = {
            "job_id": job_id,
            "filename": safe_filename,
            "created_at": time.time(),
            "scan_options": scan_options.dict(),
            "total_matches": len(filtered_matches),
            "tp_by_type": tp_counts,
            "fp_by_type": fp_counts
        }
        
        await write_meta_json(job_id, metadata, UPLOAD_DIR)
        
        # Create scan result
        result = ScanResult(
            jobId=job_id,
            fileName=safe_filename,
            piiMatches=filtered_matches,
            summary=summary,
            downloadDeidentifiedUrl=f"/download/{job_id}",
            downloadReportUrl=f"/download-report/{job_id}",
            processingTimeMs=(time.time() - start_time) * 1000  # Convert to milliseconds
        )
        
        # Store result
        await store.store_result(job_id, result)
        
        # Update job status to completed
        await store.update_job_status(job_id, "completed")
        
        # Return synchronous response as required by TASK
        return {
            "jobId": job_id,
            "status": "completed",
            "resultUrl": f"/result/{job_id}"
        }
        
    except Exception as e:
        print(f"Error processing file {safe_filename}: {e}")
        await store.update_job_status(job_id, "failed", str(e))
        raise HTTPException(status_code=500, detail=f"Processing failed: {str(e)}")

@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    options: str = Form('{"deid_method": "mask", "confidence_threshold": 0.5}')
) -> dict:
    """
    Simple upload endpoint that scans for ALL PII types by default.
    Ensures maximum detection coverage.
    
    Args:
        file: The file to scan
        options: Optional JSON string with simple options (deid_method, confidence_threshold)
    
    Returns:
        Complete scan results with all PII types detected
    """
    # Parse simple options
    try:
        simple_options = json.loads(options)
    except json.JSONDecodeError:
        simple_options = {"deid_method": "mask", "confidence_threshold": 0.5}
    
    # Get deid method from simple options
    deid_method_str = simple_options.get("deid_method", "mask")
    deid_method = DeidentificationMethod.mask if deid_method_str == "mask" else DeidentificationMethod.pseudonymize
    
    # Create comprehensive scan options with single method (NEW SCHEMA)
    all_pii_types = [PiiType.EMAIL, PiiType.PHONE, PiiType.AADHAAR, PiiType.PAN, PiiType.CREDIT_CARD]
    
    comprehensive_options = {
        "types": [pii_type.value for pii_type in all_pii_types],
        "method": deid_method.value,  # Single method for all types
        "csv": {"hasHeader": True}
    }
    
    # Call the existing scan endpoint with comprehensive options
    comprehensive_options_json = json.dumps(comprehensive_options)
    
    # Reset file pointer since we're passing it to another function
    await file.seek(0)
    
    return await scan_file(file, comprehensive_options_json)

# Remove the old background processing function as it's no longer needed

@router.get("/result/{job_id}")
async def get_scan_result(job_id: str) -> dict:
    """
    Get scan result for a job.
    
    Args:
        job_id: The job ID
        
    Returns:
        Scan result or status information
    """
    # Check job status first
    job_status = await store.get_job_status(job_id)
    if not job_status:
        raise HTTPException(status_code=404, detail="Job not found")
    
    if job_status.status == "failed":
        return {
            "status": "failed",
            "error": job_status.errorMessage or "Processing failed"
        }
    elif job_status.status in ["pending", "processing"]:
        return {
            "status": job_status.status,
            "message": "Processing in progress"
        }
    elif job_status.status == "completed":
        # Get the scan result
        result = await store.get_result(job_id)
        if not result:
            raise HTTPException(status_code=404, detail="Result not found")
        
        return result.dict()
    
    return {
        "status": "unknown",
        "message": "Unknown job status"
    }

@router.get("/download/{job_id}")
async def download_deidentified_file(job_id: str):
    """
    Download the de-identified file for a job.
    
    Args:
        job_id: The job ID
        
    Returns:
        File download response
    """
    # Check if job exists and is completed
    job_status = await store.get_job_status(job_id)
    if not job_status:
        raise HTTPException(status_code=404, detail="Job not found")
    
    if job_status.status != "completed":
        raise HTTPException(status_code=400, detail="Job not completed")
    
    # Get metadata to find the filename
    metadata = await read_meta_json(job_id, UPLOAD_DIR)
    if not metadata:
        raise HTTPException(status_code=404, detail="Job metadata not found")
    
    # Construct file path
    dirs = create_job_directories(job_id, UPLOAD_DIR)
    filename = metadata.get("filename", "file.txt")
    deidentified_filename = f"deidentified_{sanitize_filename(filename)}"
    file_path = os.path.join(dirs["deidentified_dir"], deidentified_filename)
    
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="De-identified file not found")
    
    return FileResponse(
        file_path,
        media_type="application/octet-stream",
        filename=deidentified_filename
    )

@router.get("/download-report/{job_id}")
async def download_scan_report(job_id: str):
    """
    Download the scan report for a job.
    
    Args:
        job_id: The job ID
        
    Returns:
        JSON report download
    """
    # Check if job exists and is completed
    job_status = await store.get_job_status(job_id)
    if not job_status:
        raise HTTPException(status_code=404, detail="Job not found")
    
    if job_status.status != "completed":
        raise HTTPException(status_code=400, detail="Job not completed")
    
    # Get the scan result
    result = await store.get_result(job_id)
    if not result:
        raise HTTPException(status_code=404, detail="Result not found")
    
    # Create detailed report
    report = {
        "jobId": job_id,
        "fileName": result.fileName,
        "summary": result.summary.dict(),
        "piiMatches": [match.dict() for match in result.piiMatches],
        "generated_at": time.time()
    }
    
    return JSONResponse(
        content=report,
        headers={"Content-Disposition": f"attachment; filename=scan_report_{job_id}.json"}
    )

@router.post("/save-edits/{job_id}")
async def save_edits(job_id: str, edit_request: EditRequest) -> dict:
    """
    Save inline edits for a job.
    
    Args:
        job_id: The job ID
        edit_request: The edits to apply
        
    Returns:
        Success message and updated download URL
    """
    # Check if job exists and is completed
    job_status = await store.get_job_status(job_id)
    if not job_status:
        raise HTTPException(status_code=404, detail="Job not found")
    
    if job_status.status != "completed":
        raise HTTPException(status_code=400, detail="Job not completed")
    
    # Get the scan result to validate edit IDs
    result = await store.get_result(job_id)
    if not result:
        raise HTTPException(status_code=404, detail="Result not found")
    
    # Validate that all edit IDs exist
    valid_ids = {match.id for match in result.piiMatches}
    for edit in edit_request.edits:
        if edit.id not in valid_ids:
            raise HTTPException(status_code=400, detail=f"Invalid edit ID: {edit.id}")
    
    # Apply edits to the result
    for edit in edit_request.edits:
        success = await store.update_match_value(job_id, edit.id, edit.newDeidentifiedValue)
        if not success:
            raise HTTPException(status_code=400, detail=f"Failed to update edit ID: {edit.id}")
    
    # Get updated result
    updated_result = await store.get_result(job_id)
    
    # Create new de-identified file with updated values
    metadata = await read_meta_json(job_id, UPLOAD_DIR)
    dirs = create_job_directories(job_id, UPLOAD_DIR)
    
    filename = metadata.get("filename", "file.txt")
    original_file_path = os.path.join(dirs["original_dir"], f"original_{sanitize_filename(filename)}")
    deidentified_filename = f"deidentified_{sanitize_filename(filename)}"
    deidentified_file_path = os.path.join(dirs["deidentified_dir"], deidentified_filename)
    
    # Apply all edits to create new de-identified file using new model structure
    edits = [
        {
            "original_value": match.original,        # Use original as search term
            "replacement_value": match.deidentified  # Use deidentified as replacement
        }
        for match in updated_result.piiMatches
    ]
    
    success = await replace_pii_in_file(original_file_path, deidentified_file_path, edits)
    
    if not success:
        raise HTTPException(status_code=500, detail="Failed to apply edits to file")
    
    return {
        "message": "Edits saved successfully",
        "downloadDeidentifiedUrl": f"/api/download/{job_id}"
    }
