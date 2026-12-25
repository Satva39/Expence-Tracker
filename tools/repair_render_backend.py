#!/usr/bin/env python3
"""Restore the last known-good Yearly FastAPI application and fix Render startup.

Run from any directory inside the existing Git checkout:
    py tools/repair_render_backend.py

This deliberately restores only backend/app/main.py from the known-good commit,
then applies safe CORS/health additions. It does not touch the database, models,
schemas, frontend, or user expense data.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

KNOWN_GOOD_COMMIT = "778c48a80fce12822626fcfcaf8c5da7b7654a77"
APP_PATH = "backend/app/main.py"


def run_git(root: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        ["git", *args], cwd=root, text=True, encoding="utf-8",
        errors="replace", capture_output=True,
    )
    if check and result.returncode != 0:
        details = result.stderr.strip() or result.stdout.strip()
        raise RuntimeError(f"git {' '.join(args)} failed: {details}")
    return result


def find_repo_root() -> Path:
    result = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"], text=True,
        encoding="utf-8", errors="replace", capture_output=True,
    )
    if result.returncode != 0:
        raise RuntimeError("Run this script from inside your existing Expence-Tracker Git repository.")
    return Path(result.stdout.strip()).resolve()


def main() -> int:
    try:
        root = find_repo_root()
        backend = root / "backend"
        target = root / APP_PATH
        if not backend.is_dir() or not target.parent.is_dir():
            raise RuntimeError("Expected backend/app/ folder was not found. No files were changed.")

        # Ensure the previous working source is available locally before restoring it.
        check = run_git(root, "cat-file", "-e", f"{KNOWN_GOOD_COMMIT}:{APP_PATH}", check=False)
        if check.returncode != 0:
            print("Fetching the existing repository history needed for safe recovery...")
            run_git(root, "fetch", "--no-tags", "origin", "main")

        restored = run_git(root, "show", f"{KNOWN_GOOD_COMMIT}:{APP_PATH}").stdout
        required = (
            "app = FastAPI(",
            '@app.post("/api/auth/login")',
            '@app.get("/api/expenses")',
            '@app.get("/api/monthly-recap")',
            'payment_splits',
        )
        missing = [marker for marker in required if marker not in restored]
        if missing:
            raise RuntimeError(
                "The recovery commit did not contain the expected complete expense API. "
                "No files were changed. Missing: " + ", ".join(missing)
            )

        # The recovery commit already contains normalized credential-safe CORS.
        # Verify that complete policy survived; do not unnecessarily rewrite it.
        cors_start = restored.find("app.add_middleware(\n    CORSMiddleware,")
        cookie_marker = "\n\nCOOKIE_SECURE ="
        cors_end = restored.find(cookie_marker, cors_start)
        if cors_start < 0 or cors_end < 0:
            raise RuntimeError("The recovered app has no recognizable CORS middleware. No files were changed.")
        cors_block = restored[cors_start:cors_end]
        if not all(token in cors_block for token in (
            "allow_origins=sorted(origins)",
            "allow_credentials=True",
            'allow_methods=["*"]',
            'allow_headers=["*"]',
        )):
            raise RuntimeError("The recovered CORS middleware does not match the expected safe policy. No files were changed.")

        # Expose both common health paths (Render health checks use /api/health).
        if '@app.get("/health")' not in restored:
            restored = restored.replace(
                '@app.get("/api/health")',
                '@app.get("/health")\n@app.get("/api/health")',
                1,
            )

        # A non-authenticated verification endpoint makes the deployed module clear.
        if '@app.get("/api/deployment-info")' not in restored:
            insertion = '''@app.get("/api/deployment-info")
def deployment_info():
    return {
        "service": "yearly-expense-api",
        "status": "ok",
        "entrypoint": "backend/app/main.py",
        "health": "/api/health",
        "docs": "/docs",
    }


'''
            root_route = '\n@app.get("/")\ndef root():'
            if root_route not in restored:
                raise RuntimeError("Could not locate the root route for deployment-info insertion. No files were changed.")
            restored = restored.replace(root_route, "\n" + insertion + '@app.get("/")\ndef root():', 1)

        # Final guard: never write a partial or wrong app module.
        final_required = (
            "app = FastAPI(",
            '@app.get("/api/health")',
            '@app.get("/api/deployment-info")',
            '@app.post("/api/auth/login")',
            '@app.get("/api/monthly-recap")',
        )
        if any(marker not in restored for marker in final_required):
            raise RuntimeError("Post-repair validation failed. No files were changed.")

        target.write_text(restored, encoding="utf-8", newline="\n")

        # Remove only the exact accidental circular-import shim from the prior patch.
        shim = backend / "main.py"
        if shim.is_file():
            shim_text = shim.read_text(encoding="utf-8", errors="replace")
            if "Stable Render ASGI entry point" in shim_text and "from app.main import app" in shim_text:
                shim.unlink()
                print("Removed the obsolete circular-import shim: backend/main.py")

        # The app is run as app.main:app from the backend service root.
        render_yaml = root / "render.yaml"
        if render_yaml.is_file():
            text = render_yaml.read_text(encoding="utf-8")
            text = re.sub(
                r"(?m)^\s*startCommand:.*$",
                "    startCommand: python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}",
                text,
                count=1,
            )
            if "startCommand:" not in text:
                raise RuntimeError("render.yaml has no startCommand entry; app file was repaired, but update the command manually.")
            render_yaml.write_text(text, encoding="utf-8", newline="\n")

        # Pin Python at the repository root (Render's documented lookup location)
        # and in backend for tools that resolve versions from the service root.
        (root / ".python-version").write_text("3.12.8\n", encoding="ascii")
        (backend / ".python-version").write_text("3.12.8\n", encoding="ascii")

        print("\nBackend recovery completed.")
        print("Restored: backend/app/main.py (complete FastAPI application)")
        print("CORS: verified normalized FRONTEND_ORIGINS, credentials, wildcard preflight methods/headers")
        print("Health routes: /health and /api/health")
        print("Verification route: /api/deployment-info")
        print("Render entrypoint: app.main:app (no wrapper, no circular import)")
        print("Python pin: backend/.python-version = 3.12.8")
        print("Database, models, schemas, credentials, and expense records were not modified.")
        print("\nNext: inspect git diff, commit, push main, and redeploy Render.")
        return 0
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
