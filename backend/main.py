"""Render ASGI entry point. This file is at backend/main.py, NOT app/main.py.

With Render Root Directory set to `backend`, run:
    python -m uvicorn main:app --host 0.0.0.0 --port $PORT

The actual FastAPI application and all routes live in app.main. Keeping this
thin top-level module avoids self-imports and works with Render's rootDir.
"""
from app.main import app  # noqa: F401


@app.get("/api/deployment-info")
def deployment_info():
    return {
        "status": "ok",
        "service": "yearly-expense-api",
        "entrypoint": "backend/main.py",
        "api_version": app.version,
        "health": "/api/health",
        "docs": "/docs",
    }
