"""
In-Memory Data Store - Temporary Storage for Job State and Results

This module provides a simple in-memory storage system for managing job state,
scan results, and temporary data during PII processing operations.

IMPORTANT: This is a development/demo implementation using in-memory storage.
For production deployments, this should be replaced with:
- Redis for high-performance caching
- PostgreSQL/MySQL for persistent job state
- MongoDB for document-based result storage
- Elasticsearch for searchable scan histories

Current Capabilities:
- Job lifecycle management (pending → processing → completed/failed)
- Scan result storage and retrieval
- Thread-safe operations with asyncio locks
- Automatic cleanup and memory management

Limitations:
- Data lost on service restart
- No persistence across deployments
- Limited to single-instance scaling
- No distributed computing support
"""

from typing import Dict, Optional
import asyncio
from datetime import datetime
from .models import ScanResult, JobStatus

class InMemoryStore:
    """
    Thread-safe in-memory storage for job state and processing results.
    
    This class manages the lifecycle of PII scanning jobs from creation
    through completion, providing atomic operations for state management.
    
    Architecture:
    - Separate dictionaries for job status and results
    - Asyncio locks for thread-safe operations
    - ISO timestamp tracking for audit trails
    - Atomic state transitions with error handling
    
    Data Model:
    - Jobs: Metadata and status tracking
    - Results: Complete scan output with PII matches
    - Lifecycle: pending → processing → completed/failed
    
    Thread Safety:
    All operations are protected by asyncio locks to ensure
    data consistency in concurrent processing scenarios.
    """
    
    def __init__(self):
        """
        Initialize in-memory storage with empty dictionaries and thread locks.
        
        Storage Structures:
        - _jobs: Job status and metadata indexed by job_id
        - _results: Complete scan results indexed by job_id
        - _lock: Asyncio lock for thread-safe operations
        """
        self._jobs: Dict[str, JobStatus] = {}      # Job state tracking
        self._results: Dict[str, ScanResult] = {}  # Complete scan results
        self._lock = asyncio.Lock()                # Thread safety lock
    
    async def create_job(self, job_id: str) -> JobStatus:
        """
        Create a new processing job with initial pending status.
        
        This method initializes a new job entry with timestamp tracking
        and sets the initial state to 'pending' for queue processing.
        
        Args:
            job_id (str): Unique identifier for the processing job
            
        Returns:
            JobStatus: Newly created job status object
            
        State Transition: → pending
        
        Usage: Called when a file upload is received and queued for processing
        """
        async with self._lock:
            job_status = JobStatus(
                jobId=job_id,
                status="pending",
                createdAt=datetime.now().isoformat()  # ISO format for JSON serialization
            )
            self._jobs[job_id] = job_status
            return job_status
    
    async def update_job_status(
        self, 
        job_id: str, 
        status: str, 
        error_message: Optional[str] = None
    ) -> Optional[JobStatus]:
        """
        Update job status with atomic state transitions.
        
        This method handles state changes throughout the job lifecycle,
        automatically setting completion timestamps and error details.
        
        Args:
            job_id (str): Job identifier to update
            status (str): New status (pending/processing/completed/failed)
            error_message (str, optional): Error details if status is 'failed'
            
        Returns:
            JobStatus: Updated job status object, or None if job not found
            
        State Transitions:
            pending → processing → completed/failed
            
        Automatic Actions:
            - Sets completedAt timestamp for terminal states
            - Records error messages for failed jobs
            - Maintains audit trail with timestamps
        """
        async with self._lock:
            if job_id not in self._jobs:
                return None  # Job not found
            
            # Update status
            self._jobs[job_id].status = status
            
            # Set completion timestamp for terminal states
            if status == "completed" or status == "failed":
                self._jobs[job_id].completedAt = datetime.now().isoformat()
                
            # Record error details for failed jobs
            if error_message:
                self._jobs[job_id].errorMessage = error_message
            
            return self._jobs[job_id]
    
    async def get_job_status(self, job_id: str) -> Optional[JobStatus]:
        """
        Retrieve current job status by identifier.
        
        This method provides thread-safe access to job status information
        for polling, monitoring, and frontend display purposes.
        
        Args:
            job_id (str): Job identifier to look up
            
        Returns:
            JobStatus: Current job status object, or None if not found
            
        Usage:
            - Frontend polling for progress updates
            - Error checking and debugging
            - Administrative monitoring
        """
        async with self._lock:
            return self._jobs.get(job_id)
    
    async def store_result(self, job_id: str, result: ScanResult) -> None:
        """
        Store complete scan results for a processing job.
        
        This method saves the full output of PII detection and processing,
        making it available for result retrieval and download operations.
        
        Args:
            job_id (str): Job identifier
            result (ScanResult): Complete scan results with PII matches
            
        Storage Includes:
            - All detected PII matches with confidence scores
            - Summary statistics and metrics
            - File metadata and processing information
            - Download URLs for cleaned files and reports
            
        Usage: Called when PII processing completes successfully
            
            # Update job status
            if job_id in self._jobs:
                self._jobs[job_id].status = "completed"
                self._jobs[job_id].totalMatches = result.summary.totalMatches
                self._jobs[job_id].completedAt = datetime.now().isoformat()
    
    async def get_result(self, job_id: str) -> Optional[ScanResult]:
        """
        async with self._lock:
            self._results[job_id] = result
            
            # Also update job status to completed with match count
            if job_id in self._jobs:
                self._jobs[job_id].status = "completed"
                self._jobs[job_id].totalMatches = result.summary.totalMatches
                self._jobs[job_id].completedAt = datetime.now().isoformat()
    
    async def get_result(self, job_id: str) -> Optional[ScanResult]:
        """
        Retrieve complete scan results by job identifier.
        
        Args:
            job_id (str): Job identifier to look up
            
        Returns:
            ScanResult: Complete scan results, or None if not found
            
        Usage: Called when frontend requests results for display or download
        """
        async with self._lock:
            return self._results.get(job_id)
    
    async def update_match_value(self, job_id: str, match_id: str, new_value: str) -> bool:
        """
        Update a specific PII match value after manual user editing.
        
        This method allows users to manually correct detection results
        or adjust de-identification values for specific matches.
        
        Args:
            job_id (str): Job identifier containing the match
            match_id (str): Unique identifier of the match to update
            new_value (str): New de-identified value to use
            
        Returns:
            bool: True if match was found and updated, False otherwise
            
        Use Cases:
            - Correcting false positive detections
            - Adjusting de-identification method for specific instances
            - Fine-tuning results before final export
        """
        async with self._lock:
            if job_id not in self._results:
                return False
            
            result = self._results[job_id]
            for match in result.piiMatches:
                if match.id == match_id:
                    match.deidentified = new_value
                    return True
            
            return False
    
    async def list_jobs(self) -> Dict[str, JobStatus]:
        """
        Retrieve all job statuses for administrative monitoring.
        
        Returns:
            Dict[str, JobStatus]: Copy of all job statuses indexed by job_id
            
        Usage:
            - Administrative dashboards
            - System monitoring and debugging
            - Cleanup operations
            
        Note: Returns a copy to prevent external modification of internal state
        """
        async with self._lock:
            return self._jobs.copy()
    
    async def cleanup_job(self, job_id: str) -> bool:
        """
        Remove job data and results from memory to free resources.
        
        This method permanently removes all data associated with a job,
        including status tracking and scan results.
        
        Args:
            job_id (str): Job identifier to remove
            
        Returns:
            bool: True if any data was removed, False if job not found
            
        Usage:
            - Automatic cleanup after download completion
            - Manual cleanup for failed or abandoned jobs
            - Memory management in long-running services
            
        Warning: This operation is irreversible and will lose all job data
        """
        async with self._lock:
            job_removed = self._jobs.pop(job_id, None) is not None
            result_removed = self._results.pop(job_id, None) is not None
            return job_removed or result_removed

# Global store instance - singleton pattern for application-wide access
# In production, this would be replaced with proper dependency injection
store = InMemoryStore()
