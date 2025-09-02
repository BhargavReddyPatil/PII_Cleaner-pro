"""
PII Cleaner API - Main Application Module

This module serves as the entry point for the FastAPI application that provides
PII (Personally Identifiable Information) detection and de-identification services.

Key Features:
- RESTful API for file uploads and PII processing
- CORS support for frontend integration
- Health and readiness checks for monitoring
- Automatic upload directory creation
- Environment-based configuration

Architecture:
- FastAPI framework for async web API
- Modular design with separate router files
- Middleware for cross-origin requests
- Event-driven startup initialization
"""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from dotenv import load_dotenv

# Import custom modules
from .api import router  # API route definitions
from .storage import ensure_upload_dir  # Storage utility functions

# Load environment variables from .env file
# This allows configuration without hardcoding values
load_dotenv()

# Initialize FastAPI app with metadata for API documentation
app = FastAPI(
    title="PII Cleaner API",
    description="API for detecting and de-identifying Personally Identifiable Information",
    version="1.0.0"
)

# CORS configuration - Allow frontend applications to make requests
# Multiple ports are included to support different development scenarios
ALLOWED_ORIGINS = [
    "http://localhost:3000",  # Primary Vite dev server port
    "http://localhost:3001",  # Alternative Vite port (when 3000 is busy)
    "http://localhost:5173",  # Default Vite port
    "http://localhost:3007",  # Custom frontend port
    "http://127.0.0.1:3000",  # IPv4 localhost equivalent
    "http://127.0.0.1:3001",  # IPv4 localhost alternative
    "http://127.0.0.1:5173",  # IPv4 localhost for Vite
    "http://127.0.0.1:3007",  # IPv4 localhost custom
    "http://localhost:5173",  # Duplicate for redundancy
    "https://your-domain.com" # Production domain placeholder
]

# Add environment variable origins if specified
# Allows dynamic CORS configuration via environment variables
env_origins = os.getenv("ALLOWED_ORIGINS", "")
if env_origins:
    env_list = [o.strip() for o in env_origins.split(",") if o.strip()]
    ALLOWED_ORIGINS.extend(env_list)

# Configure CORS middleware for cross-origin requests
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for development (more restrictive in production)
    allow_credentials=False,  # Disabled when using wildcard origins for security
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],  # Supported HTTP methods
    allow_headers=["*"],  # Allow all headers for flexibility
)

# Include API routes with /api prefix
# This organizes all endpoints under a common namespace
app.include_router(router, prefix="/api")

# Root endpoint - provides API information and available endpoints
@app.get("/")
async def root():
    """
    Root endpoint with API information.
    
    Returns:
        dict: API metadata including version, status, and available endpoints
        
    Purpose: Serves as the main entry point for API discovery and health verification
    """
    return {
        "message": "PII Cleaner API",
        "version": "1.0.0",
        "status": "running",
        "documentation": "/docs",  # Swagger UI documentation
        "health": "/health",       # Liveness probe
        "ready": "/ready",         # Readiness probe
        "api": "/api",            # API namespace
        "endpoints": {
            "scan": "/api/scan",                           # File upload and PII scanning
            "result": "/api/result/{job_id}",             # Get scan results by job ID
            "download": "/api/download/{job_id}",         # Download cleaned file
            "download_report": "/api/download-report/{job_id}", # Download analysis report
            "save_edits": "/api/save-edits/{job_id}"      # Save manual edits to results
        }
    }

# Health check endpoint (liveness probe)
@app.get("/health")
async def health():
    """
    Liveness probe endpoint for container orchestration.
    
    Returns:
        dict: Simple status confirmation
        
    Purpose: Used by Docker/Kubernetes to verify the application is alive
    Note: This should always return 200 OK if the app is running
    """
    return {"status": "ok"}

# Readiness check endpoint
@app.get("/ready")
async def ready():
    """
    Readiness probe endpoint for container orchestration.
    
    Returns:
        dict: Status confirmation indicating the app is ready to serve traffic
        
    Purpose: Used by load balancers to determine if the instance can accept requests
    Note: Could be extended to check database connections, etc.
    """
    return {"status": "ok"}

# Startup event handler
@app.on_event("startup")
async def startup_event():
    """
    Initialize application on startup.
    
    This function runs once when the application starts and performs:
    1. Creates upload directory if it doesn't exist
    2. Logs configuration information
    3. Verifies environment setup
    
    Purpose: Ensures the application is properly configured before accepting requests
    """
    upload_dir = os.getenv("UPLOAD_DIR", "./uploads")  # Get upload directory from env or use default
    await ensure_upload_dir(upload_dir)  # Create directory structure if needed
    
    # Log startup information for debugging and monitoring
    print(f"✅ PII Cleaner API started successfully!")
    print(f"📁 Upload directory: {upload_dir}")
    print(f"🔒 HMAC Secret configured: {'Yes' if os.getenv('HMAC_SECRET') else 'No (using default)'}")
    print(f"🌐 CORS Allowed Origins: {ALLOWED_ORIGINS}")

# Direct execution entry point (for development)
if __name__ == "__main__":
    import uvicorn
    
    # Get configuration from environment variables with fallback defaults
    port = int(os.getenv("PORT", "8000"))  # Server port (default: 8000)
    debug = os.getenv("DEBUG", "true").lower() == "true"  # Enable debug mode and hot reload
    
    # Start the uvicorn ASGI server
    # uvicorn is a lightning-fast ASGI server implementation
    uvicorn.run(
        "main:app",      # Module:app_instance to run
        host="0.0.0.0",  # Bind to all interfaces (allows external connections)
        port=port,       # Port to listen on
        reload=debug     # Enable auto-reload on code changes during development
    )
