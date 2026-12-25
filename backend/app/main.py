import os
import calendar
from collections import defaultdict
from datetime import date, timedelta
from typing import Literal

from fastapi import FastAPI, Depends, HTTPException, Response, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import func, inspect, text
from sqlalchemy.exc import IntegrityError

from .database import Base, engine, get_db
from .models import User, Expense
from .schemas import RegisterInput, LoginInput, UserOutput, ExpenseInput, ExpenseOutput
from .security import hash_password, verify_password, create_access_token, get_current_user

Base.metadata.create_all(bind=engine)
# Additive compatibility migration for databases created before split payments existed.
with engine.begin() as connection:
    expense_columns = {column["name"] for column in inspect(engine).get_columns("expenses")}
    if "payment_splits" not in expense_columns:
        connection.execute(text("ALTER TABLE expenses ADD COLUMN payment_splits JSON"))
app = FastAPI(
    title="Yearly Expense Journal API",
    version="1.2.0",
    description="Private, user-scoped expense tracking with live calendar and period summaries.",
)

# Normalize configured origins: browser Origin headers never include a trailing slash.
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
)

COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"
COOKIE_NAME = "expense_session"
COOKIE_MAX_AGE = 60 * 60 * 24 * 7


def set_session_cookie(response: Response, user_id: int):
    response.set_cookie(
        key=COOKIE_NAME,
        value=create_access_token(user_id),
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=COOKIE_MAX_AGE,
        path="/",
    )


def expense_to_dict(expense: Expense):
    return {
        "id": expense.id,
        "title": expense.title,
        "amount": float(expense.amount),
        "category": expense.category,
        "expense_date": expense.expense_date.isoformat(),
        "payment_method": expense.payment_method,
        "payment_splits": [
            {"method": split["method"], "amount": float(split["amount"])}
            for split in (expense.payment_splits or [])
        ] or None,
        "note": expense.note,
        "created_at": expense.created_at.isoformat(),
    }


def month_bounds(year: int, month: int):
    start = date(year, month, 1)
    last_day = calendar.monthrange(year, month)[1]
    return start, date(year, month, last_day)


def get_user_expenses(db: Session, user: User, start: date, end: date):
    return db.query(Expense).filter(
        Expense.owner_id == user.id,
        Expense.expense_date >= start,
        Expense.expense_date <= end,
    ).order_by(Expense.expense_date.desc(), Expense.id.desc()).all()


def date_label(value: date):
    return value.strftime("%d %b %Y")


@app.get("/health")
@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "yearly-expense-api",
        "api_version": app.version,
        "current_year": date.today().year,
        "tracking": "all_dates",
    }


@app.post("/api/auth/register", response_model=UserOutput, status_code=201)
def register(payload: RegisterInput, response: Response, db: Session = Depends(get_db)):
    normalized_email = str(payload.email).lower().strip()
    if db.query(User).filter(func.lower(User.email) == normalized_email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    user = User(name=payload.name.strip(), email=normalized_email, password_hash=hash_password(payload.password))
    db.add(user)
    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    set_session_cookie(response, user.id)
    return user


@app.post("/api/auth/login", response_model=UserOutput)
def login(payload: LoginInput, response: Response, db: Session = Depends(get_db)):
    normalized_email = str(payload.email).lower().strip()
    user = db.query(User).filter(func.lower(User.email) == normalized_email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    set_session_cookie(response, user.id)
    return user


@app.post("/api/auth/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, secure=COOKIE_SECURE, samesite="lax")
    return {"message": "Signed out"}


@app.get("/api/auth/me", response_model=UserOutput)
def me(user: User = Depends(get_current_user)):
    return user


@app.get("/api/expenses", response_model=list[ExpenseOutput])
def list_expenses(
    start_date: date | None = None,
    end_date: date | None = None,
    category: str | None = None,
    search: str | None = Query(default=None, max_length=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=422, detail="The start date must be on or before the end date")
    query = db.query(Expense).filter(Expense.owner_id == user.id)
    if start_date:
        query = query.filter(Expense.expense_date >= start_date)
    if end_date:
        query = query.filter(Expense.expense_date <= end_date)
    if category and category != "All":
        query = query.filter(Expense.category == category)
    if search:
        query = query.filter(Expense.title.ilike(f"%{search.strip()}%"))
    return query.order_by(Expense.expense_date.desc(), Expense.id.desc()).all()


@app.post("/api/expenses", response_model=ExpenseOutput, status_code=201)
def create_expense(payload: ExpenseInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    values = payload.model_dump(exclude={"payment_splits"})
    values["payment_splits"] = [
        {"method": split.method, "amount": str(split.amount)}
        for split in (payload.payment_splits or [])
    ]
    expense = Expense(owner_id=user.id, **values)
    db.add(expense)
    db.commit()
    db.refresh(expense)
    return expense


@app.put("/api/expenses/{expense_id}", response_model=ExpenseOutput)
def update_expense(expense_id: int, payload: ExpenseInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    expense = db.query(Expense).filter(Expense.id == expense_id, Expense.owner_id == user.id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    values = payload.model_dump(exclude={"payment_splits"})
    for key, value in values.items():
        setattr(expense, key, value)
    expense.payment_splits = [
        {"method": split.method, "amount": str(split.amount)}
        for split in (payload.payment_splits or [])
    ]
    db.commit()
    db.refresh(expense)
    return expense


@app.delete("/api/expenses/{expense_id}")
def delete_expense(expense_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    expense = db.query(Expense).filter(Expense.id == expense_id, Expense.owner_id == user.id).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    db.delete(expense)
    db.commit()
    return {"message": "Expense deleted"}


@app.get("/api/calendar")
def calendar_month(
    year: int = Query(ge=1900, le=2100),
    month: int = Query(ge=1, le=12),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    start, end = month_bounds(year, month)
    items = get_user_expenses(db, user, start, end)
    daily = defaultdict(lambda: {"total": 0.0, "count": 0})
    for item in items:
        key = item.expense_date.isoformat()
        daily[key]["total"] += float(item.amount)
        daily[key]["count"] += 1
    return {
        "year": year,
        "month": month,
        "days": [
            {"date": key, "total": round(value["total"], 2), "count": value["count"]}
            for key, value in sorted(daily.items())
        ],
    }


@app.get("/api/analytics")
def analytics(
    year: int = Query(default_factory=lambda: date.today().year, ge=1900, le=2100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expenses = get_user_expenses(db, user, date(year, 1, 1), date(year, 12, 31))
    monthly = []
    category_totals = defaultdict(float)
    total = 0.0
    for month in range(1, 13):
        month_start, month_end = month_bounds(year, month)
        month_items = [e for e in expenses if month_start <= e.expense_date <= month_end]
        amount = round(sum(float(e.amount) for e in month_items), 2)
        monthly.append({"month": calendar.month_abbr[month], "month_number": month, "total": amount, "count": len(month_items)})
        total += amount
    for expense in expenses:
        category_totals[expense.category] += float(expense.amount)
    categories = [{"category": name, "total": round(value, 2)} for name, value in sorted(category_totals.items(), key=lambda item: item[1], reverse=True)]
    active_days = len({e.expense_date for e in expenses})
    biggest = max(monthly, key=lambda item: item["total"], default={"month": "—", "total": 0})
    recent = [expense_to_dict(e) for e in expenses[:6]]
    now = date.today()
    months_in_scope = now.month if year == now.year else 12
    return {
        "year": year,
        "total": round(total, 2),
        "count": len(expenses),
        "active_days": active_days,
        "average_monthly": round(total / max(months_in_scope, 1), 2),
        "average_per_entry": round(total / len(expenses), 2) if expenses else 0,
        "biggest_month": biggest,
        "monthly": monthly,
        "categories": categories,
        "recent": recent,
    }


@app.get("/api/summary")
def summary(
    period: Literal["day", "week", "month", "year"] = "month",
    on_date: date = Query(default_factory=date.today, alias="date"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if period == "day":
        start = end = on_date
        label = on_date.strftime("%A, %d %B %Y")
    elif period == "week":
        start = on_date - timedelta(days=on_date.weekday())
        end = start + timedelta(days=6)
        label = f"{start.strftime('%d %b %Y')} – {end.strftime('%d %b %Y')}"
    elif period == "year":
        start, end = date(on_date.year, 1, 1), date(on_date.year, 12, 31)
        label = str(on_date.year)
    else:
        start, end = month_bounds(on_date.year, on_date.month)
        label = on_date.strftime("%B %Y")

    items = get_user_expenses(db, user, start, end)
    total = round(sum(float(item.amount) for item in items), 2)
    categories = defaultdict(float)
    daily = defaultdict(float)
    for item in items:
        categories[item.category] += float(item.amount)
        daily[item.expense_date] += float(item.amount)
    top_categories = sorted(categories.items(), key=lambda item: item[1], reverse=True)[:3]
    top_day = max(daily.items(), key=lambda item: item[1]) if daily else None
    biggest_expense = max(items, key=lambda item: float(item.amount)) if items else None
    day_count = max((end - start).days + 1, 1)
    return {
        "period": period,
        "label": label,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "total": total,
        "count": len(items),
        "average": round(total / len(items), 2) if items else 0,
        "average_per_day": round(total / day_count, 2) if items else 0,
        "top_categories": [{"category": category, "total": round(amount, 2)} for category, amount in top_categories],
        "top_day": {"date": top_day[0].isoformat(), "total": round(top_day[1], 2)} if top_day else None,
        "biggest_expense": expense_to_dict(biggest_expense) if biggest_expense else None,
        "daily_breakdown": [
            {"date": current.isoformat(), "total": round(daily.get(current, 0.0), 2)}
            for current in (start + timedelta(days=offset) for offset in range(day_count))
        ] if period in {"day", "week", "month"} else [],
    }


@app.get("/api/monthly-recap")
def monthly_recap(
    today: date | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Reveal the previous month's editorial recap for the first seven days after month close."""
    today = today or date.today()
    if today.day > 7:
        return {"available": False, "reason": "The monthly recap window has closed."}
    first_this_month = date(today.year, today.month, 1)
    previous_month_end = first_this_month - timedelta(days=1)
    start, end = month_bounds(previous_month_end.year, previous_month_end.month)
    items = get_user_expenses(db, user, start, end)
    total = round(sum(float(item.amount) for item in items), 2)
    category_totals = defaultdict(float)
    day_totals = defaultdict(float)
    for item in items:
        category_totals[item.category] += float(item.amount)
        day_totals[item.expense_date] += float(item.amount)
    top_category = max(category_totals.items(), key=lambda row: row[1]) if category_totals else None
    biggest_day = max(day_totals.items(), key=lambda row: row[1]) if day_totals else None
    biggest_expense = max(items, key=lambda item: float(item.amount)) if items else None

    prior_end = start - timedelta(days=1)
    prior_start = date(prior_end.year, prior_end.month, 1)
    prior_items = get_user_expenses(db, user, prior_start, prior_end)
    prior_total = round(sum(float(item.amount) for item in prior_items), 2)
    difference = round(total - prior_total, 2)
    change_percent = round((difference / prior_total) * 100, 1) if prior_total else None

    return {
        "available": True,
        "year": start.year, "month": start.month,
        "label": start.strftime("%B %Y"),
        "available_until": (end + timedelta(days=7)).isoformat(),
        "total": total, "count": len(items),
        "top_category": {"category": top_category[0], "total": round(top_category[1], 2)} if top_category else None,
        "biggest_day": {"date": biggest_day[0].isoformat(), "total": round(biggest_day[1], 2)} if biggest_day else None,
        "biggest_expense": expense_to_dict(biggest_expense) if biggest_expense else None,
        "previous_month_total": prior_total, "change_amount": difference,
        "change_percent": change_percent,
        "daily_totals": [{"date": day.isoformat(), "total": round(amount, 2)} for day, amount in sorted(day_totals.items())],
    }


@app.get("/")
def root():
    return {"name": "Yearly Expense Journal API", "docs": "/docs", "health": "/api/health"}
