#!/usr/bin/env python3
"""
PII Cleaner Backend Server Startup Script
Starts the FastAPI backend server using uvicorn
"""

import os
import sys
import subprocess
from pathlib import Path

def main():
    # Get the backend directory path
    backend_dir = Path(__file__).parent.absolute()
    project_root = backend_dir.parent
    
    print(f"🚀 Starting PII Cleaner Backend Server...")
    print(f"📁 Backend directory: {backend_dir}")
    print(f"📁 Project root: {project_root}")
    
    # Check if we're in a virtual environment
    venv_python = project_root / ".venv" / "Scripts" / "python.exe"
    if venv_python.exists():
        python_executable = str(venv_python)
        print(f"🐍 Using virtual environment: {python_executable}")
    else:
        python_executable = sys.executable
        print(f"🐍 Using system Python: {python_executable}")
    
    # Check if uvicorn is available
    try:
        result = subprocess.run(
            [python_executable, "-c", "import uvicorn; print(uvicorn.__version__)"],
            cwd=backend_dir,
            capture_output=True,
            text=True,
            check=True
        )
        print(f"✅ Uvicorn version: {result.stdout.strip()}")
    except subprocess.CalledProcessError:
        print("❌ Error: uvicorn not found. Please install requirements:")
        print("   pip install -r requirements.txt")
        return 1
    
    # Start the server
    try:
        print("🌟 Starting server on http://0.0.0.0:8085...")
        print("⚡ Hot reload enabled")
        print("🔄 Press Ctrl+C to stop")
        print("-" * 50)
        
        # Run uvicorn
        subprocess.run([
            python_executable, "-m", "uvicorn", 
            "app.main:app",
            "--host", "0.0.0.0",
            "--port", "8085",
            "--reload"
        ], cwd=backend_dir, check=True)
        
    except KeyboardInterrupt:
        print("\n🛑 Server stopped by user")
        return 0
    except subprocess.CalledProcessError as e:
        print(f"❌ Error starting server: {e}")
        return 1

if __name__ == "__main__":
    sys.exit(main())
