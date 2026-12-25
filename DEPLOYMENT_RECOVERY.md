# Yearly deployment recovery

This is a minimal recovery bundle from the uploaded `Expence Tracker` project. It deliberately excludes `.env`, credentials, `.git`, virtual environments, `node_modules`, and database files.

## What is verified in the source

- `backend/app/main.py` contains the real FastAPI application and does not import `app.main` from itself.
- The application exposes `/`, `/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, expenses, analytics, summaries, and monthly recaps.
- `render.yaml` uses `backend` as the Render root and `app.main:app` as the ASGI target.
- Both Python version pins are `3.12.8`.
- `frontend/vercel.json` proxies `/api/*` to `https://expense-tracker-xin7.onrender.com/api/*`.
- `frontend/src/api.js` uses same-origin `/api/*` paths in production; `VITE_API_URL` is only used in local development.

## Apply locally

1. Extract this ZIP into your existing project root (the folder containing `.git`, `backend`, and `frontend`).
2. Replace the included files at their matching paths. Do not delete or overwrite either `.env` file.
3. In PowerShell at the project root:

   ```powershell
   git status
   git add backend/app/main.py backend/app/schemas.py backend/requirements.txt backend/.python-version .python-version render.yaml frontend/vercel.json frontend/src/api.js
   git commit -m "Restore Yearly FastAPI service and deployment config"
   git push origin main
   ```

   If Git says there are no changes, that is fine: the corrected files are already committed.

## Render: update the existing service

Open the existing `Expense-Tracker` Web Service and set:

| Setting | Value |
|---|---|
| Root Directory | `backend` |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT` |
| Health Check Path | `/api/health` |

Keep the existing Neon `DATABASE_URL`. Do not reset or recreate the database. Confirm the service environment has:

- `PYTHON_VERSION=3.12.8` (the checked-in `backend/.python-version` is also pinned to 3.12.8)
- `COOKIE_SECURE=true`
- `SECRET_KEY` set to a long random secret
- `FRONTEND_ORIGINS` set to the exact Vercel origin from Vercel Project Settings → Domains, without a trailing slash

Do not set `PORT` yourself; Render supplies it. Save settings and use **Manual Deploy → Deploy latest commit** if Auto-Deploy has not started a deployment.

In the Render logs, the selected commit must include the restored app, and startup must not show `ImportError: cannot import name 'app' from partially initialized module 'app.main'`.

## Verify before testing login

Open the actual Render service URL followed by `/api/health`. Expected: HTTP 200 JSON with `"status":"ok"`.

Then open the Vercel project domain followed by `/api/health`. Expected: the same HTTP 200 JSON through the Vercel rewrite.

Only after both health checks pass, test registration/login. If Render `/api/health` is still a plain-text 404, Render is not serving the app yet (wrong service URL, wrong service settings, or latest commit not deployed). Changing CORS or React code cannot fix that upstream 404.

## Vercel

Keep Root Directory `frontend`, Framework Preset `Vite`, Build Command `npm run build`, Output Directory `dist`, and Install Command `npm install`. Remove the production `VITE_API_URL` variable if one exists: production deliberately uses same-origin `/api/*` rewrites.

If the Render service's actual `onrender.com` hostname differs from the one in `frontend/vercel.json`, update that one destination to the exact hostname shown in Render, then redeploy Vercel.

## Security note

Do not upload `.env` files or include them in ZIPs. The previously uploaded project archive contained ignored local `.env` files; rotate the Neon database password and the application's `SECRET_KEY`, then update Render's environment. Changing `SECRET_KEY` invalidates existing login sessions but does not delete expense rows. Change any password that was visible in a screenshot.
