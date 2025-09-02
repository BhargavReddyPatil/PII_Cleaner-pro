"""
Data Models Module - Pydantic Models for API and Data Validation

This module defines all data structures used throughout the PII Cleaner application.
Using Pydantic provides automatic validation, serialization, and API documentation.

Key Model Categories:
1. ENUMS: Standardized constants for PII types, methods, and statuses
2. CONFIGURATION: Models for scan options and CSV handling
3. DETECTION RESULTS: Models for PII matches and analysis results
4. API RESPONSES: Structured responses for frontend consumption

Benefits of Pydantic Models:
- Automatic type validation and conversion
- JSON serialization/deserialization
- FastAPI integration for automatic API docs
- Runtime type checking and error reporting
- Data consistency across application layers
"""

from typing import List, Optional, Literal, Dict, Any
from pydantic import BaseModel
from enum import Enum

class PiiType(str, Enum):
    """
    Enumeration of supported PII (Personally Identifiable Information) types.
    
    Each type represents a category of sensitive data that can be detected
    and de-identified by the system. Adding new types requires corresponding
    detection logic in the detectors module.
    
    Current Support:
    - AADHAAR: Indian national ID number (12-digit with checksum validation)
    - PAN: Permanent Account Number (Indian tax ID with specific format)
    - EMAIL: Email addresses with domain validation
    - PHONE: Phone numbers with international format support
    - CREDIT_CARD: Credit/debit card numbers with Luhn algorithm validation
    
    Design Pattern: String enum for JSON serialization compatibility
    """
    AADHAAR = "AADHAAR"
    PAN = "PAN"
    EMAIL = "EMAIL"
    PHONE = "PHONE"
    CREDIT_CARD = "CREDIT_CARD"

class DeidentificationMethod(str, Enum):
    """
    Enumeration of available de-identification techniques.
    
    Different methods provide different levels of privacy protection
    and data utility preservation:
    
    - MASK: Partial masking (e.g., "john@example.com" → "jo**@ex****le.com")
    - PSEUDONYMIZE: Consistent hashing (e.g., "john@example.com" → "a1b2c3d4e5f6")
    
    Each method balances privacy protection with analytical utility.
    The choice depends on use case requirements and compliance needs.
    """
    mask = "mask"
    pseudonymize = "pseudonymize"

class ValidationStatus(str, Enum):
    """
    Classification of detection accuracy for machine learning feedback.
    
    Used to track the accuracy of PII detection algorithms and improve
    the system through feedback loops:
    
    - TP (True Positive): Correctly identified actual PII
    - FP (False Positive): Incorrectly flagged non-PII as PII
    
    This enables:
    - Precision/recall calculation for model evaluation
    - Training data generation for ML model improvement
    - User feedback collection for algorithm tuning
    """
    TP = "TP"  # True Positive - correctly identified PII
    FP = "FP"  # False Positive - incorrectly flagged as PII

class RowContext(BaseModel):
    """
    Contextual information from the same data row as detected PII.
    
    In CSV files, PII often appears alongside related information.
    Capturing this context helps with:
    - Better de-identification (consistent names for same person)
    - Improved validation (checking if name matches other fields)
    - Enhanced user experience (showing related data for verification)
    
    Attributes:
        firstName: First name from the same row (if available)
        lastName: Last name from the same row (if available)
        
    Privacy Note: Context data is also subject to de-identification
    """
    firstName: Optional[str] = None
    lastName: Optional[str] = None

class CsvOptions(BaseModel):
    """
    Configuration options for CSV file processing.
    
    CSV files require specific handling due to their structured nature.
    These options control how the parser interprets and processes CSV data.
    
    Attributes:
        hasHeader: Whether the first row contains column headers
        columnsToScan: Specific columns to scan (None = scan all columns)
        
    Future Extensions:
        - delimiter: Custom field separator
        - encoding: File encoding (UTF-8, ISO-8859-1, etc.)
        - quoteChar: Custom quote character
        - skipRows: Rows to skip at the beginning
    """
    hasHeader: bool = True
    columnsToScan: Optional[List[str]] = None

class ScanOptions(BaseModel):
    """
    Complete configuration for a PII scanning operation.
    
    This model defines all parameters needed to perform PII detection
    and de-identification on uploaded files.
    
    Attributes:
        types: List of PII types to detect (filters detection algorithms)
        method: De-identification method to apply to all detected PII
        csv: CSV-specific options (only used for CSV files)
        
    Validation Rules:
        - At least one PII type must be specified
        - Method must be valid for all selected PII types
        - CSV options only relevant for CSV files
    """
    types: List[PiiType]
    method: DeidentificationMethod  # Single method applied to all detected PII
    csv: Optional[CsvOptions] = None

class PiiMatch(BaseModel):
    """
    Represents a single instance of detected PII with full metadata.
    
    This is the core data structure for PII detection results, containing
    all information needed for analysis, validation, and de-identification.
    
    Attributes:
        id: Unique identifier for this match (for tracking and updates)
        type: Category of PII detected (email, phone, etc.)
        original: Full unmasked source value (for processing only)
        deidentified: Value after de-identification method applied
        deidMethod: Specific method used for this instance
        validationStatus: Classification of detection accuracy (TP/FP)
        confidence: Detection confidence score (0.0 to 0.95)
        rowContext: Related information from the same data row
        
    Security Considerations:
        - Original value should not be logged or displayed
        - Use deidentified value for all user-facing operations
        - Confidence helps users prioritize manual review efforts
    """
    id: str
    type: PiiType
    original: str  # Full unmasked source token - HANDLE WITH CARE
    deidentified: str  # Safe value for display and processing
    deidMethod: DeidentificationMethod  # Method applied to this specific match
    validationStatus: ValidationStatus  # TP/FP classification for ML feedback
    confidence: float  # Detection confidence (0.0-0.95, capped to indicate uncertainty)
    rowContext: RowContext  # Contextual data from same row (first/last names)

class ScanSummary(BaseModel):
    """
    Aggregate statistics for a completed PII scan operation.
    
    Provides high-level metrics for quick assessment of scan results
    and system performance monitoring.
    
    Attributes:
        countsByType: Number of matches found for each PII type
        totalMatches: Total number of PII instances detected
        tpByType: True positive counts by PII type (validated matches)
        fpByType: False positive counts by PII type (likely errors)
        
    Use Cases:
        - Dashboard metrics for administrators
        - Performance monitoring and alerting
        - User feedback on scan completeness
        - Quality assurance for detection algorithms
    """
    countsByType: Dict[str, int]
    totalMatches: int
    tpByType: Dict[str, int]  # True positives by type (accurate detections)
    fpByType: Dict[str, int]  # False positives by type (detection errors)

class ScanResult(BaseModel):
    """
    Complete results of a PII scanning operation.
    
    This model encompasses all output from a scan job, including
    individual matches, summary statistics, and job metadata.
    
    Attributes:
        jobId: Unique identifier for the scan job
        fileName: Name of the processed file
        piiMatches: List of all PII instances detected
        summary: Aggregate statistics and metrics
        downloadDeidentifiedUrl: URL to download cleaned file
        downloadReportUrl: URL to download analysis report
        processingTimeMs: Time taken to process (for performance monitoring)
        errorMessage: Error details if processing failed
        
    Usage:
        This is the primary response model for completed scan operations.
        Frontend uses this data to display results, statistics, and download links.
    """
    jobId: str
    fileName: str
    piiMatches: List[PiiMatch]
    summary: ScanSummary
    downloadDeidentifiedUrl: str
    downloadReportUrl: str
    processingTimeMs: Optional[float] = None
    errorMessage: Optional[str] = None

class JobStatus(BaseModel):
    """
    Status tracking for asynchronous scan operations.
    
    Provides real-time status updates for long-running scan jobs,
    enabling progress tracking and error handling in the frontend.
    
    Attributes:
        jobId: Unique identifier for tracking
        status: Current processing state (pending/processing/completed/failed)
        createdAt: ISO timestamp when job was created
        completedAt: ISO timestamp when job finished (if applicable)
        totalMatches: Number of PII matches found (when completed)
        errorMessage: Error details if job failed
        
    State Transitions:
        pending → processing → completed/failed
    """
    jobId: str
    status: Literal["pending", "processing", "completed", "failed"]
    createdAt: str
    completedAt: Optional[str] = None
    totalMatches: Optional[int] = None
    errorMessage: Optional[str] = None

class EditItem(BaseModel):
    """
    Individual edit operation for manual PII correction.
    
    Allows users to manually override detection results or
    modify de-identification values.
    
    Attributes:
        id: Unique identifier of the PII match to edit
        newMaskedValue: New de-identified value to use
        
    Use Cases:
        - Correcting false positives (marking as non-PII)
        - Adjusting de-identification method for specific instances
        - Fine-tuning results before final export
    """
    id: str
    newMaskedValue: str

class EditRequest(BaseModel):
    """
    Batch request for multiple manual edits to PII results.
    
    Enables efficient bulk editing of detection results before
    finalizing the de-identified output.
    
    Attributes:
        edits: List of individual edit operations to apply
        keepOriginalMapping: Whether to preserve original→pseudonym mappings
        
    Processing:
        - Validates all edit IDs exist in the job results
        - Applies edits atomically (all succeed or all fail)
        - Updates both display values and output files
        - Maintains audit trail of manual modifications
    """
    edits: List[EditItem]
    keepOriginalMapping: bool = False
