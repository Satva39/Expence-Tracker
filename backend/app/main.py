"""Stable Render ASGI entry point for the Yearly expense tracker.

Render service settings must use Root Directory: backend and Start Command:
    python -m uvicorn main:app --host 0.0.0.0 --port 10000

The real application and all existing routes remain in app.main.
"""
from app.main import app  # noqa: F401


@app.get("/api/deployment-info", include_in_schema=True)
def deployment_info():
    """Small unauthenticated endpoint to verify Render serves this application."""
    return {
        "service": "yearly-expense-api",
        "status": "ok",
        "entrypoint": "backend/main.py",
        "health": "/api/health",
        "docs": "/docs",
    }
