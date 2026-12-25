"""Safely patch backend/app/main.py for deployment CORS and health checks.

Run this from the project root after extracting the patch ZIP:
    python tools/apply_backend_cors_fix.py
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAIN = ROOT / "backend" / "app" / "main.py"

OLD_CORS = '''origins = [origin.strip() for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
)'''

NEW_CORS = '''# Normalize configured origins: browser Origin headers never include a trailing slash.
# Keep localhost available for local development; production normally uses the
# same-origin Vercel rewrite and therefore does not require cross-origin CORS.
configured_origins = os.getenv("FRONTEND_ORIGINS", "")
origins = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    *(
        origin.strip().rstrip("/")
        for origin in configured_origins.split(",")
        if origin.strip()
    ),
}
app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)'''

OLD_HEALTH = '''@app.get("/api/health")
def health():
    return {"status": "ok", "current_year": date.today().year, "tracking": "all_dates"}'''

NEW_HEALTH = '''@app.get("/health")
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "yearly-expense-api",
        "current_year": date.today().year,
        "tracking": "all_dates",
    }'''


def main() -> None:
    if not MAIN.is_file():
        raise SystemExit(
            f"Cannot find {MAIN}. Extract this ZIP into the repository root, "
            "the folder that contains backend/ and frontend/."
        )

    source = MAIN.read_text(encoding="utf-8")
    changed = False

    if OLD_CORS in source:
        source = source.replace(OLD_CORS, NEW_CORS, 1)
        changed = True
    elif NEW_CORS not in source:
        raise SystemExit(
            "The expected CORS block was not found. No files were changed. "
            "Your backend/app/main.py differs from the supported repository version."
        )

    if OLD_HEALTH in source:
        source = source.replace(OLD_HEALTH, NEW_HEALTH, 1)
        changed = True
    elif NEW_HEALTH not in source:
        raise SystemExit(
            "The expected /api/health function was not found. No files were changed. "
            "Check backend/app/main.py before applying this patch."
        )

    if changed:
        MAIN.write_text(source, encoding="utf-8", newline="\n")
        print("Patched backend/app/main.py successfully.")
    else:
        print("backend/app/main.py already contains the deployment fixes; no change needed.")


if __name__ == "__main__":
    main()
