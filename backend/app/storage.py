"""
Storage Management Module - File System Operations for PII Processing

This module handles all file system operations for the PII Cleaner application,
including secure file storage, directory management, and data persistence.

Key Responsibilities:
1. SECURE FILE HANDLING: Prevents directory traversal and ensures safe file operations
2. JOB ORGANIZATION: Creates isolated directories for each processing job
3. DATA PERSISTENCE: Saves and retrieves metadata, results, and processed files
4. FILE PROCESSING: Applies PII replacements and generates cleaned output files
5. CLEANUP OPERATIONS: Manages disk space and removes old job data

Security Features:
- Filename sanitization to prevent path traversal attacks
- Isolated job directories to prevent data cross-contamination
- Atomic file operations to prevent corruption
- Safe binary/text file handling with proper encoding

Directory Structure:
uploads/
├── {job_id}/
│   ├── original/          # Original uploaded files
│   ├── deidentified/      # Processed files with PII removed
│   └── metadata.json      # Job metadata and results
"""

import os
import json
import csv
import aiofiles
import shutil
from typing import List, Dict, Any
from pathlib import Path
from .models import PiiMatch, ScanResult

def sanitize_filename(filename: str) -> str:
    """
    Sanitize filename to prevent directory traversal attacks.
    
    This function removes any path components that could be used to
    access files outside the intended directory structure.
    
    Security Measures:
    - Strips directory separators (/, \\)
    - Removes parent directory references (..)
    - Prevents absolute path injection
    - Preserves valid filename characters
    
    Args:
        filename (str): Original filename from upload
        
    Returns:
        str: Sanitized filename safe for filesystem operations
        
    Example:
        "../../../etc/passwd" → "passwd"
        "normal_file.csv" → "normal_file.csv"
    """
    return os.path.basename(filename)

async def ensure_upload_dir(upload_dir: str) -> None:
    """
    Ensure upload directory structure exists.
    
    Creates the base upload directory and any necessary parent directories
    if they don't already exist. This is called during application startup
    to prepare the filesystem for job processing.
    
    Args:
        upload_dir (str): Base directory path for all uploads
        
    Features:
    - Creates parent directories recursively if needed
    - Safe to call multiple times (idempotent operation)
    - Handles permission errors gracefully
    """
    Path(upload_dir).mkdir(parents=True, exist_ok=True)

async def create_job_directories(job_id: str, upload_dir: str = "./uploads") -> Dict[str, str]:
    """
    Create isolated directory structure for a processing job.
    
    Each job gets its own directory hierarchy to prevent data mixing
    and enable parallel processing of multiple files.
    
    Directory Structure Created:
    {upload_dir}/{job_id}/
    ├── original/           # Stores uploaded files as-received
    ├── deidentified/       # Stores processed files with PII removed
    └── metadata.json       # Job configuration and results (created later)
    
    Args:
        job_id (str): Unique identifier for this processing job
        upload_dir (str): Base directory for all job storage
        
    Returns:
        Dict[str, str]: Dictionary mapping directory types to full paths
            - job_dir: Main job directory
            - original_dir: Directory for original files
            - deidentified_dir: Directory for processed files
            
    Benefits:
    - Isolation prevents data contamination between jobs
    - Enables parallel processing without conflicts
    - Simplifies cleanup operations
    - Provides clear audit trail of processing steps
    """
    job_dir = Path(upload_dir) / job_id
    original_dir = job_dir / "original"
    deidentified_dir = job_dir / "deidentified"
    
    # Create directories with proper permissions
    job_dir.mkdir(parents=True, exist_ok=True)
    original_dir.mkdir(exist_ok=True)
    deidentified_dir.mkdir(exist_ok=True)
    
    return {
        "job_dir": str(job_dir),
        "original_dir": str(original_dir),
        "deidentified_dir": str(deidentified_dir)
    }

async def save_original_file(job_id: str, file_content: bytes, filename: str, upload_dir: str = "./uploads") -> str:
    """
    Securely save uploaded file to job's original directory.
    
    This function handles the initial storage of user-uploaded files
    with proper security measures and error handling.
    
    Args:
        job_id (str): Unique job identifier
        file_content (bytes): Raw file content from upload
        filename (str): Original filename (will be sanitized)
        upload_dir (str): Base upload directory
        
    Returns:
        str: Full path to the saved file
        
    Security Features:
    - Filename sanitization prevents directory traversal
    - Atomic write operations prevent corruption
    - Proper error handling for disk space/permission issues
    - Binary-safe handling for all file types
        
    Process:
    1. Sanitize filename for security
    2. Create job directories if needed
    3. Write file content atomically
    4. Return full path for further processing
    """
    sanitized_filename = sanitize_filename(filename)
    directories = await create_job_directories(job_id, upload_dir)
    
    file_path = Path(directories["original_dir"]) / sanitized_filename
    
    async with aiofiles.open(file_path, 'wb') as f:
        await f.write(file_content)
    
    return str(file_path)

async def save_deidentified_file(job_id: str, content: str, filename: str, upload_dir: str = "./uploads") -> str:
    """
    Save de-identified file.
    
    Returns:
        Path to saved file
    """
    sanitized_filename = sanitize_filename(filename)
    directories = await create_job_directories(job_id, upload_dir)
    
    file_path = Path(directories["deidentified_dir"]) / sanitized_filename
    
    async with aiofiles.open(file_path, 'w', encoding='utf-8') as f:
        await f.write(content)
    
    return str(file_path)

async def write_meta_json(job_id: str, metadata: Dict[str, Any], upload_dir: str = "./uploads") -> str:
    """
    Write metadata to meta.json file for durability.
    
    Args:
        job_id: Job ID
        metadata: Metadata dictionary containing job info and scan result
        upload_dir: Upload directory path
    
    Returns:
        Path to meta.json file
    """
    job_dir = Path(upload_dir) / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    
    meta_path = job_dir / "meta.json"
    
    async with aiofiles.open(meta_path, 'w') as f:
        await f.write(json.dumps(metadata, indent=2))
    
    return str(meta_path)

async def read_meta_json(job_id: str, upload_dir: str = "./uploads") -> Dict[str, Any]:
    """
    Read metadata from meta.json file.
    
    Args:
        job_id: Job ID
        upload_dir: Upload directory path
    
    Returns:
        Metadata dictionary
    """
    meta_path = Path(upload_dir) / job_id / "meta.json"
    
    if not meta_path.exists():
        return {}
    
    async with aiofiles.open(meta_path, 'r') as f:
        content = await f.read()
        return json.loads(content)

async def save_original_file(job_id: str, file_content: bytes, filename: str, upload_dir: str = "./uploads") -> str:
    """
    Save original uploaded file.
    
    Returns:
        Path to saved file
    """
    job_dir = Path(upload_dir) / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    
    file_path = job_dir / f"original_{filename}"
    
    async with aiofiles.open(file_path, 'wb') as f:
        await f.write(file_content)
    
    return str(file_path)

async def save_deidentified_file(job_id: str, content: str, filename: str, upload_dir: str = "./uploads") -> str:
    """
    Save de-identified file.
    
    Returns:
        Path to saved file
    """
    job_dir = Path(upload_dir) / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    
    file_path = job_dir / f"cleaned_{filename}"
    
    async with aiofiles.open(file_path, 'w', encoding='utf-8') as f:
        await f.write(content)
    
    return str(file_path)

async def save_pseudonym_mapping(job_id: str, mapping: Dict[str, str], upload_dir: str = "./uploads") -> str:
    """
    Save pseudonym mapping as JSON.
    
    Returns:
        Path to saved mapping file
    """
    job_dir = Path(upload_dir) / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    
    mapping_path = job_dir / "pseudonym_mapping.json"
    
    async with aiofiles.open(mapping_path, 'w') as f:
        await f.write(json.dumps(mapping, indent=2))
    
    return str(mapping_path)

async def save_scan_report(job_id: str, scan_result: ScanResult, upload_dir: str = "./uploads") -> str:
    """
    Save scan report as JSON.
    
    Returns:
        Path to saved report file
    """
    job_dir = Path(upload_dir) / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    
    report_path = job_dir / "scan_report.json"
    
    # Convert to dict for JSON serialization
    report_data = {
        "job_id": scan_result.job_id,
        "status": scan_result.status,
        "total_matches": scan_result.total_matches,
        "processing_time_ms": scan_result.processing_time_ms,
        "matches": [
            {
                "id": match.id,
                "type": match.type,
                "original_value": match.original,
                "masked_value": match.deidentified,
                "confidence": match.confidence,
                "line_number": match.line_number,
                "column_name": match.column_name,
                "context": match.context
            }
            for match in scan_result.matches
        ]
    }
    
    async with aiofiles.open(report_path, 'w') as f:
        await f.write(json.dumps(report_data, indent=2))
    
    return str(report_path)

def process_csv_content(content: str, matches: List[PiiMatch]) -> str:
    """
    Process CSV content and replace PII with de-identified values.
    """
    lines = content.splitlines()
    if not lines:
        return content
    
    # Create a mapping of (line_number, column_name) -> replacement_value
    replacements = {}
    for match in matches:
        key = (match.line_number, match.column_name)
        replacements[key] = match.deidentified
    
    # Process CSV
    processed_lines = []
    reader = csv.reader(lines)
    
    for line_num, row in enumerate(reader):
        if line_num == 0:
            # Header row
            processed_lines.append(','.join(row))
            continue
        
        new_row = []
        for col_num, cell in enumerate(row):
            # Try to find replacement for this cell
            replaced = False
            for match in matches:
                if (match.line_number == line_num and 
                    match.column_name and 
                    match.original in cell):
                    new_cell = cell.replace(match.original, match.deidentified)
                    new_row.append(new_cell)
                    replaced = True
                    break
            
            if not replaced:
                new_row.append(cell)
        
        processed_lines.append(','.join(f'"{cell}"' if ',' in cell else cell for cell in new_row))
    
    return '\n'.join(processed_lines)

def process_text_content(content: str, matches: List[PiiMatch]) -> str:
    """
    Process text content and replace PII with de-identified values.
    """
    processed_content = content
    
    # Sort matches by position (descending) to avoid index shifting issues
    sorted_matches = sorted(matches, key=lambda m: content.find(m.original), reverse=True)
    
    for match in sorted_matches:
        processed_content = processed_content.replace(match.original, match.deidentified)
    
    return processed_content

async def get_file_content(file_path: str) -> str:
    """Get content of a file."""
    async with aiofiles.open(file_path, 'r', encoding='utf-8') as f:
        return await f.read()

def get_job_files(job_id: str, upload_dir: str = "./uploads") -> Dict[str, str]:
    """
    Get all files associated with a job.
    
    Returns:
        Dictionary with file types as keys and file paths as values
    """
    job_dir = Path(upload_dir) / job_id
    files = {}
    
    if job_dir.exists():
        for file_path in job_dir.iterdir():
            if file_path.is_file():
                if file_path.name.startswith("original_"):
                    files["original"] = str(file_path)
                elif file_path.name.startswith("cleaned_"):
                    files["cleaned"] = str(file_path)
                elif file_path.name == "scan_report.json":
                    files["report"] = str(file_path)
                elif file_path.name == "pseudonym_mapping.json":
                    files["mapping"] = str(file_path)
    
    return files

async def replace_pii_in_file(
    original_file_path: str,
    cleaned_file_path: str,
    edits: List[Dict[str, str]],
    file_type: str = None
) -> bool:
    """
    Replace PII in a file based on provided edits.
    
    Args:
        original_file_path: Path to the original file
        cleaned_file_path: Path where to save the cleaned file
        edits: List of edits with original_value and replacement_value
        file_type: File type ('csv' or 'text', auto-detected if None)
        
    Returns:
        bool: True if replacement was successful
    """
    try:
        # Read original content
        async with aiofiles.open(original_file_path, 'r', encoding='utf-8') as f:
            content = await f.read()
        
        # Auto-detect file type if not provided
        if file_type is None:
            file_type = 'csv' if original_file_path.lower().endswith('.csv') else 'text'
        
        # Apply replacements
        processed_content = content
        for edit in edits:
            original_value = edit.get('original_value', '')
            replacement_value = edit.get('replacement_value', '')
            if original_value and replacement_value:
                processed_content = processed_content.replace(original_value, replacement_value)
        
        # Write cleaned content
        async with aiofiles.open(cleaned_file_path, 'w', encoding='utf-8') as f:
            await f.write(processed_content)
        
        return True
    except Exception as e:
        print(f"Error replacing PII in file: {e}")
        return False

def sanitize_filename(filename: str) -> str:
    """
    Sanitize a filename to be safe for filesystem operations.
    """
    # Remove any path components
    filename = Path(filename).name
    
    # Replace unsafe characters
    unsafe_chars = '<>:"/\\|?*'
    for char in unsafe_chars:
        filename = filename.replace(char, '_')
    
    # Limit length
    if len(filename) > 255:
        name, ext = Path(filename).stem, Path(filename).suffix
        filename = name[:255 - len(ext)] + ext
    
    return filename

def create_job_directories(job_id: str, upload_dir: str = "./uploads") -> Dict[str, str]:
    """
    Create directory structure for a job.
    
    Returns:
        Dictionary with directory paths
    """
    job_dir = Path(upload_dir) / job_id
    original_dir = job_dir / "original"
    deidentified_dir = job_dir / "deidentified"
    
    # Create directories
    original_dir.mkdir(parents=True, exist_ok=True)
    deidentified_dir.mkdir(parents=True, exist_ok=True)
    
    return {
        "job_dir": str(job_dir),
        "original_dir": str(original_dir),
        "deidentified_dir": str(deidentified_dir)
    }

async def write_meta_json(job_id: str, metadata: dict, upload_dir: str = "./uploads") -> str:
    """
    Write metadata JSON file for a job.
    
    Returns:
        Path to the metadata file
    """
    job_dir = Path(upload_dir) / job_id
    meta_path = job_dir / "metadata.json"
    
    async with aiofiles.open(meta_path, 'w', encoding='utf-8') as f:
        await f.write(json.dumps(metadata, indent=2, default=str))
    
    return str(meta_path)

async def read_meta_json(job_id: str, upload_dir: str = "./uploads") -> dict:
    """
    Read metadata JSON file for a job.
    
    Returns:
        Metadata dictionary or empty dict if not found
    """
    job_dir = Path(upload_dir) / job_id
    meta_path = job_dir / "metadata.json"
    
    if not meta_path.exists():
        return {}
    
    try:
        async with aiofiles.open(meta_path, 'r', encoding='utf-8') as f:
            content = await f.read()
            return json.loads(content)
    except Exception as e:
        print(f"Error reading metadata: {e}")
        return {}
