# Yearly Render runtime repair

## Root cause confirmed from the Render log

The previous deployment patch replaced `backend/app/main.py` with a shim containing:

```python
from app.main import app
```

But Render was also starting `app.main:app`. This makes `app.main` import itself while it is only partially initialized, producing the circular-import exception shown in the deployment log. The app never starts, so Render returns 404 for `/api/health`, `/docs`, and authentication routes.

## Apply the repair on Windows

1. Extract this ZIP into the root of your existing `Expence-Tracker` repository. Allow `render.yaml` to replace the existing file.
2. Open PowerShell in the repository root (the folder containing `.git`, `backend`, `frontend`, and `render.yaml`).
3. Run:

```powershell
py tools/repair_render_backend.py
```

The script retrieves the complete working `backend/app/main.py` from the known-good repository commit `778c48a80fce12822626fcfcaf8c5da7b7654a77`, checks that all key routes and payment-split support exist, restores that complete application module, adds normalized CORS and deployment health endpoints, and removes only the exact obsolete circular-import shim if present. It does not touch `models.py`, `schemas.py`, `database.py`, `security.py`, the frontend, or database records.

The ZIP also includes the corrected `render.yaml` and `.python-version` at the repository and backend roots.

## Review and push

```powershell
git status --short
git diff -- backend/app/main.py render.yaml backend/.python-version
git add backend/app/main.py backend/main.py render.yaml backend/.python-version tools/repair_render_backend.py
git commit -m "Restore FastAPI app entrypoint and fix Render startup"
git push origin main
```

If `backend/main.py` did not exist, `git add backend/main.py` may report a pathspec error; in that case use:

```powershell
git add -A
git commit -m "Restore FastAPI app entrypoint and fix Render startup"
git push origin main
```

## Render dashboard settings

Because the service was created manually, its dashboard Start Command can override `render.yaml`. Open Render → the existing Expense-Tracker service → Settings → Build & Deploy, and set:

- Root Directory: `backend`
- Build Command: `pip install -r requirements.txt`
- Start Command: `python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}`

In Environment, confirm `PYTHON_VERSION` is `3.12.8`, `DATABASE_URL` is the existing Neon connection string, `SECRET_KEY` is set, and `COOKIE_SECURE=true`. Do not paste secrets into GitHub or the frontend. Do not reset the Neon database.

## Verify before testing login

After Render deploys, test these routes on the actual Render service hostname:

- `/api/health` → HTTP 200 JSON with `status: ok`
- `/api/deployment-info` → HTTP 200 JSON with `entrypoint: backend/app/main.py`
- `/docs` → FastAPI Swagger UI

Then test `https://YOUR-VERCEL-DOMAIN.vercel.app/api/health`. It should return the same health JSON through the Vercel rewrite. Only then test registration/login.

The frontend's current Vercel rewrite already points to `https://expense-tracker-xin7.onrender.com`; this repair intentionally does not alter it. If the Render service Settings page shows a different onrender.com hostname, update `frontend/vercel.json` to that exact hostname before deploying Vercel.

## Important

This fixes the precise circular import in the supplied Render log. It cannot guarantee that no future deployment or environment issue will occur, but it restores the real FastAPI module, aligns the ASGI import path with the service root, and adds explicit endpoints to verify which application is running.
