# Yearly — 2027 Expense Tracker

A responsive personal expense journal for 2027, built with **React + Vite** and **Python + FastAPI**. Each account sees and manages only its own expenses. It includes a monthly dashboard, transaction ledger, category insights, CSV export, and daily / weekly / monthly / yearly summaries that can be shared manually through WhatsApp.

## Features

- Email + password registration and sign-in.
- Passwords hashed with Argon2; authentication uses an HttpOnly session cookie.
- Every expense query and mutation is scoped to the signed-in user on the backend.
- Expense date validation is restricted to 1 January–31 December 2027.
- Dashboard with total recorded, entry count, active days, average monthly spend, monthly chart, category breakdown and recent entries.
- Add, edit, search, filter and delete expenses.
- Export the currently filtered transaction list as CSV.
- Daily, weekly, monthly and yearly summaries, with a WhatsApp share link and copy-to-clipboard option.
- INR formatting and responsive desktop / tablet / mobile layouts.
- SQLite for local development; Neon PostgreSQL supported for deployment via `DATABASE_URL`.

## Project structure

```text
2027-expense-tracker/
├── backend/
│   ├── app/
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   └── security.py
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── App.jsx
│   │   ├── api.js
│   │   └── styles.css
│   ├── .env.example
│   ├── package.json
│   └── vercel.json
├── render.yaml
└── README.md
```

## Run locally

You need Node.js 20+ and Python 3.11+.

### 1. Start the backend

Open a terminal in the project root:

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

**Windows PowerShell**

```powershell
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux**

```bash
source .venv/bin/activate
```

Install packages and create your local environment file:

```bash
pip install -r requirements.txt
```

Copy `backend/.env.example` to `backend/.env`, then set a private `SECRET_KEY`. Leave `DATABASE_URL` empty for SQLite during local development.

PowerShell example:

```powershell
Copy-Item .env.example .env
```

Start the API:

```bash
uvicorn app.main:app --reload --port 8000
```

The API health check is at `http://localhost:8000/api/health` and interactive API documentation is at `http://localhost:8000/docs`.

### 2. Start the React frontend

Open a second terminal:

```bash
cd frontend
npm install
```

Copy `frontend/.env.example` to `frontend/.env` (it points to the local API at `http://localhost:8000`):

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

Start the frontend:

```bash
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173`.

## Deploy the backend to Render

1. Push this project to a GitHub repository.
2. In Render, choose **New → Blueprint** and select the repository. Render reads the root `render.yaml`.
3. Set `DATABASE_URL` on the service to your Neon PostgreSQL connection string. Use the pooled or direct Neon connection string and keep `sslmode=require` if Neon provides it.
4. Render generates `SECRET_KEY` from the Blueprint configuration. Keep it private and do not reuse the example value.
5. Set `FRONTEND_ORIGINS` to your deployed Vercel frontend origin, for example `https://your-project.vercel.app` (no trailing slash).
6. Keep `COOKIE_SECURE=true` in production.
7. Wait for the service to become healthy at `/api/health`. Its service URL should be `https://expense-tracker-2027-api.onrender.com` to match the Vercel rewrite configured in `frontend/vercel.json`.

If Render assigns a different service hostname, edit `frontend/vercel.json` so the rewrite destination uses the actual Render hostname, then redeploy the frontend.

## Deploy the frontend to Vercel

1. Import the same GitHub repository into Vercel.
2. Set the **Root Directory** to `frontend`.
3. Use the Vite defaults: build command `npm run build`, output directory `dist`.
4. The included `frontend/vercel.json` proxies `/api/*` requests to the Render backend. This keeps the browser-facing API requests same-origin, which is important for the secure HttpOnly session cookie.
5. Deploy the frontend. Copy its public origin into Render's `FRONTEND_ORIGINS`, then redeploy the backend if you changed that value.

For local development, `frontend/.env` directs the browser to `http://localhost:8000`, so the Vercel rewrite is not involved.

## Neon PostgreSQL

Neon is optional for local development. For deployment, create a PostgreSQL project in Neon and copy its connection string into Render's `DATABASE_URL` environment variable. Do not place database credentials in React or commit a `.env` file. The SQLAlchemy backend automatically uses PostgreSQL when `DATABASE_URL` is present, and falls back to a local SQLite file when it is absent.

## Security notes

- Session tokens are stored in an **HttpOnly** cookie rather than browser-accessible local storage.
- Production cookie settings use `Secure` and `SameSite=Lax`.
- The API checks the account owner on expense reads, updates and deletes; changing an expense ID cannot expose another user's record.
- Passwords are hashed using Argon2.
- `SECRET_KEY` and `DATABASE_URL` belong only in backend environment variables.
- WhatsApp sharing is user-initiated. The site does not message anyone automatically; it opens WhatsApp with a period summary that the user can review and send.
- The summary contains totals and category amounts, not account credentials or a link to private expense data.

Before a public launch, use a strong unique `SECRET_KEY`, verify your Vercel and Render origins, and consider adding account deletion, database migrations, backups, rate limiting and email-based password recovery.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/register` | Create an account |
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Sign out |
| GET | `/api/auth/me` | Current session |
| GET | `/api/expenses` | List the current user's expenses |
| POST | `/api/expenses` | Add an expense |
| PUT | `/api/expenses/{id}` | Update an owned expense |
| DELETE | `/api/expenses/{id}` | Delete an owned expense |
| GET | `/api/analytics?year=2027` | Yearly dashboard data |
| GET | `/api/summary?period=week&date=2027-06-10` | Period summary |

All expense and summary endpoints require a valid signed-in session. Expense records are scoped to the authenticated user.
