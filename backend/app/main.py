import os
import calendar
import hashlib
import secrets
from datetime import datetime
from collections import defaultdict
from datetime import date, timedelta
from typing import Literal
from io import BytesIO

from fastapi import FastAPI, Depends, HTTPException, Response, Query
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import func, inspect, text
from sqlalchemy.exc import IntegrityError
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment

from .database import Base, engine, get_db
from .models import User, Expense, SharedReport, Budget, RecurringTransaction, SavingsGoal, UserCategory
from .schemas import (RegisterInput, LoginInput, UserOutput, ExpenseInput, ExpenseOutput, CategoryInput, BudgetInput, RecurringInput, SavingsGoalInput, SavingsContributionInput, EXPENSE_CATEGORIES, INCOME_CATEGORIES)
from .security import hash_password, verify_password, create_access_token, get_current_user

Base.metadata.create_all(bind=engine)
# Additive compatibility migration for databases created before split payments existed.
with engine.begin() as connection:
    expense_columns = {column["name"] for column in inspect(engine).get_columns("expenses")}
    if "payment_splits" not in expense_columns:
        connection.execute(text("ALTER TABLE expenses ADD COLUMN payment_splits JSON"))
    if "transaction_type" not in expense_columns:
        connection.execute(text("ALTER TABLE expenses ADD COLUMN transaction_type VARCHAR(12) DEFAULT 'expense' NOT NULL"))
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
        "transaction_type": getattr(expense, "transaction_type", "expense") or "expense",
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


DEFAULT_CATEGORY_META = {
    "Food": ("🍲", "#D99D61"), "Transport": ("🛺", "#729B8B"),
    "Shopping": ("🛍️", "#9484C8"), "Bills": ("🧾", "#D57E82"),
    "Education": ("📚", "#6D97C7"), "Health": ("🌿", "#8EAA76"),
    "Entertainment": ("🎬", "#C78FB0"), "Travel": ("✈️", "#75AEB0"),
    "Other": ("✦", "#A4A9A8"), "Salary": ("💼", "#6D9B79"),
    "Business": ("🏢", "#6C91B6"), "Gift": ("🎁", "#C78FB0"),
    "Investment": ("📈", "#789D83"), "Other income": ("✦", "#A4A9A8"),
}


def category_is_allowed(db: Session, user: User, category: str, transaction_type: str) -> bool:
    defaults = INCOME_CATEGORIES if transaction_type == "income" else EXPENSE_CATEGORIES
    if category in defaults:
        return True
    return db.query(UserCategory).filter(
        UserCategory.owner_id == user.id,
        func.lower(UserCategory.name) == category.lower(),
        UserCategory.transaction_type == transaction_type,
    ).first() is not None


def ensure_category(db: Session, user: User, category: str, transaction_type: str):
    if not category_is_allowed(db, user, category, transaction_type):
        raise HTTPException(status_code=422, detail="Choose a built-in or custom category for this transaction type")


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


@app.get("/api/categories")
def list_categories(
    transaction_type: Literal["expense", "income"] | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    names = sorted(EXPENSE_CATEGORIES if transaction_type == "expense" else INCOME_CATEGORIES if transaction_type == "income" else EXPENSE_CATEGORIES | INCOME_CATEGORIES)
    result = [
        {"id": None, "name": name, "transaction_type": "income" if name in INCOME_CATEGORIES else "expense", "icon": DEFAULT_CATEGORY_META.get(name, ("✦", "#A4A9A8"))[0], "color": DEFAULT_CATEGORY_META.get(name, ("✦", "#A4A9A8"))[1], "custom": False}
        for name in names
    ]
    query = db.query(UserCategory).filter(UserCategory.owner_id == user.id)
    if transaction_type:
        query = query.filter(UserCategory.transaction_type == transaction_type)
    result.extend(
        {"id": row.id, "name": row.name, "transaction_type": row.transaction_type, "icon": row.icon, "color": row.color, "custom": True}
        for row in query.order_by(UserCategory.name.asc()).all()
    )
    return result


@app.post("/api/categories", status_code=201)
def create_category(payload: CategoryInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    all_defaults = EXPENSE_CATEGORIES | INCOME_CATEGORIES
    if payload.name.casefold() in {name.casefold() for name in all_defaults}:
        raise HTTPException(status_code=409, detail="That category is already available by default")
    duplicate = db.query(UserCategory).filter(
        UserCategory.owner_id == user.id,
        func.lower(UserCategory.name) == payload.name.lower(),
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="You already have a category with that name")
    row = UserCategory(owner_id=user.id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "transaction_type": row.transaction_type, "icon": row.icon, "color": row.color, "custom": True}


@app.delete("/api/categories/{category_id}")
def delete_category(category_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(UserCategory).filter(UserCategory.id == category_id, UserCategory.owner_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Custom category not found")
    used_in_expenses = db.query(Expense.id).filter(Expense.owner_id == user.id, Expense.category == row.name).first()
    used_in_budgets = db.query(Budget.id).filter(Budget.owner_id == user.id, Budget.category == row.name).first()
    used_in_recurring = db.query(RecurringTransaction.id).filter(RecurringTransaction.owner_id == user.id, RecurringTransaction.category == row.name).first()
    if used_in_expenses or used_in_budgets or used_in_recurring:
        raise HTTPException(status_code=409, detail="This category is already in use. Move its transactions, budgets and bills before deleting it.")
    db.delete(row)
    db.commit()
    return {"message": "Custom category deleted"}


@app.get("/api/expenses", response_model=list[ExpenseOutput])
def list_expenses(
    start_date: date | None = None,
    end_date: date | None = None,
    category: str | None = None,
    payment_method: str | None = None,
    transaction_type: str | None = None,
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
    if payment_method and payment_method != "All":
        query = query.filter(Expense.payment_method == payment_method)
    if transaction_type and transaction_type != "All":
        query = query.filter(Expense.transaction_type == transaction_type)
    if search:
        query = query.filter(Expense.title.ilike(f"%{search.strip()}%"))
    return query.order_by(Expense.expense_date.desc(), Expense.id.desc()).all()


@app.get("/api/expenses/export.xlsx")
def export_expenses_xlsx(
    start_date: date | None = None,
    end_date: date | None = None,
    category: str | None = None,
    payment_method: str | None = None,
    transaction_type: str | None = None,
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
    if payment_method and payment_method != "All":
        query = query.filter(Expense.payment_method == payment_method)
    if transaction_type and transaction_type != "All":
        query = query.filter(Expense.transaction_type == transaction_type)
    if search:
        query = query.filter(Expense.title.ilike(f"%{search.strip()}%"))
    items = query.order_by(Expense.expense_date.desc(), Expense.id.desc()).all()

    def safe_cell(value):
        if isinstance(value, str) and value.lstrip(" \t\r\n")[:1] in {"=", "+", "-", "@"}:
            return "'" + value
        return value

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Transactions"
    headers = ["Type", "Description", "Amount (INR)", "Category", "Date", "Payment method", "Payment split", "Note"]
    sheet.append(headers)
    for cell in sheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="426B54")
        cell.alignment = Alignment(vertical="center")
    for item in items:
        split_text = " + ".join(
            f"{safe_cell(split.get('method', ''))}: {split.get('amount', '')}"
            for split in (item.payment_splits or [])
        ) or item.payment_method
        sheet.append([
            item.transaction_type or "expense",
            safe_cell(item.title),
            float(item.amount),
            safe_cell(item.category),
            item.expense_date,
            safe_cell(item.payment_method),
            safe_cell(split_text),
            safe_cell(item.note or ""),
        ])
        sheet.cell(sheet.max_row, 3).number_format = '₹#,##0.00'
        sheet.cell(sheet.max_row, 5).number_format = "dd mmm yyyy"
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    for column, width in {"A": 13, "B": 32, "C": 17, "D": 20, "E": 16, "F": 20, "G": 38, "H": 48}.items():
        sheet.column_dimensions[column].width = width
    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="yearly-expenses.xlsx"',
            "Cache-Control": "no-store, max-age=0",
        },
    )


@app.post("/api/expenses", response_model=ExpenseOutput, status_code=201)
def create_expense(payload: ExpenseInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ensure_category(db, user, payload.category, payload.transaction_type)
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
    ensure_category(db, user, payload.category, payload.transaction_type)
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
    items = [item for item in get_user_expenses(db, user, start, end) if item.transaction_type == "expense"]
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
    all_entries = get_user_expenses(db, user, date(year, 1, 1), date(year, 12, 31))
    expenses = [item for item in all_entries if item.transaction_type == "expense"]
    incomes = [item for item in all_entries if item.transaction_type == "income"]
    monthly = []
    category_totals = defaultdict(float)
    total = 0.0
    income_total = round(sum(float(item.amount) for item in incomes), 2)
    for month in range(1, 13):
        month_start, month_end = month_bounds(year, month)
        month_items = [e for e in expenses if month_start <= e.expense_date <= month_end]
        month_income = [e for e in incomes if month_start <= e.expense_date <= month_end]
        amount = round(sum(float(e.amount) for e in month_items), 2)
        income_amount = round(sum(float(e.amount) for e in month_income), 2)
        monthly.append({"month": calendar.month_abbr[month], "month_number": month, "total": amount, "income_total": income_amount, "net_cash_flow": round(income_amount - amount, 2), "count": len(month_items)})
        total += amount
    for expense in expenses:
        category_totals[expense.category] += float(expense.amount)
    categories = [{"category": name, "total": round(value, 2)} for name, value in sorted(category_totals.items(), key=lambda item: item[1], reverse=True)]
    active_days = len({e.expense_date for e in expenses})
    biggest = max(monthly, key=lambda item: item["total"], default={"month": "—", "total": 0})
    recent = [expense_to_dict(e) for e in all_entries[:6]]
    now = date.today()
    months_in_scope = now.month if year == now.year else 12
    return {
        "year": year,
        "total": round(total, 2),
        "income_total": income_total,
        "net_cash_flow": round(income_total - total, 2),
        "count": len(all_entries),
        "expense_count": len(expenses),
        "income_count": len(incomes),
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

    items = [item for item in get_user_expenses(db, user, start, end) if item.transaction_type == "expense"]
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
    items = [item for item in get_user_expenses(db, user, start, end) if item.transaction_type == "expense"]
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
    prior_items = [item for item in get_user_expenses(db, user, prior_start, prior_end) if item.transaction_type == "expense"]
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


def add_recurrence(value: date, frequency: str) -> date:
    if frequency == "weekly":
        return value + timedelta(days=7)
    if frequency == "yearly":
        try:
            return value.replace(year=value.year + 1)
        except ValueError:
            return value.replace(year=value.year + 1, day=28)
    next_month = value.month + 1
    next_year = value.year + (1 if next_month == 13 else 0)
    next_month = 1 if next_month == 13 else next_month
    return date(next_year, next_month, min(value.day, calendar.monthrange(next_year, next_month)[1]))


def budget_to_dict(db: Session, budget: Budget):
    start, end = month_bounds(budget.year, budget.month)
    spent = db.query(func.coalesce(func.sum(Expense.amount), 0)).filter(
        Expense.owner_id == budget.owner_id,
        Expense.category == budget.category,
        Expense.expense_date >= start,
        Expense.expense_date <= end,
    ).scalar() or 0
    limit_amount = float(budget.limit_amount)
    spent_amount = float(spent)
    return {
        "id": budget.id,
        "category": budget.category,
        "limit_amount": limit_amount,
        "spent_amount": round(spent_amount, 2),
        "remaining_amount": round(limit_amount - spent_amount, 2),
        "progress_percent": round((spent_amount / limit_amount) * 100, 1) if limit_amount else 0,
        "month": budget.month,
        "year": budget.year,
    }


@app.get("/api/budgets")
def list_budgets(
    year: int = Query(default_factory=lambda: date.today().year, ge=2026, le=2100),
    month: int = Query(default_factory=lambda: date.today().month, ge=1, le=12),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.query(Budget).filter(Budget.owner_id == user.id, Budget.year == year, Budget.month == month).order_by(Budget.category.asc()).all()
    return [budget_to_dict(db, item) for item in rows]


@app.post("/api/budgets", status_code=201)
def save_budget(payload: BudgetInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ensure_category(db, user, payload.category, "expense")
    budget = db.query(Budget).filter(
        Budget.owner_id == user.id, Budget.category == payload.category,
        Budget.year == payload.year, Budget.month == payload.month,
    ).first()
    if budget:
        budget.limit_amount = payload.limit_amount
    else:
        budget = Budget(owner_id=user.id, **payload.model_dump())
        db.add(budget)
    db.commit()
    db.refresh(budget)
    return budget_to_dict(db, budget)


@app.delete("/api/budgets/{budget_id}")
def delete_budget(budget_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    budget = db.query(Budget).filter(Budget.id == budget_id, Budget.owner_id == user.id).first()
    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")
    db.delete(budget)
    db.commit()
    return {"message": "Budget deleted"}


@app.get("/api/recurring")
def list_recurring(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = date.today()
    rows = db.query(RecurringTransaction).filter(
        RecurringTransaction.owner_id == user.id, RecurringTransaction.active.is_(True)
    ).order_by(RecurringTransaction.next_due_date.asc()).all()
    return [{
        "id": row.id, "title": row.title, "amount": float(row.amount), "category": row.category,
        "payment_method": row.payment_method, "frequency": row.frequency,
        "next_due_date": row.next_due_date.isoformat(),
        "days_until_due": (row.next_due_date - today).days,
    } for row in rows]


@app.post("/api/recurring", status_code=201)
def create_recurring(payload: RecurringInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ensure_category(db, user, payload.category, "expense")
    row = RecurringTransaction(owner_id=user.id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "title": row.title, "amount": float(row.amount), "category": row.category, "payment_method": row.payment_method, "frequency": row.frequency, "next_due_date": row.next_due_date.isoformat()}


@app.post("/api/recurring/{recurring_id}/record")
def record_recurring_payment(recurring_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(RecurringTransaction).filter(
        RecurringTransaction.id == recurring_id, RecurringTransaction.owner_id == user.id, RecurringTransaction.active.is_(True)
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Recurring bill not found")
    due_date = row.next_due_date
    expense = Expense(
        owner_id=user.id, title=row.title, amount=row.amount, category=row.category,
        expense_date=due_date, payment_method=row.payment_method,
        payment_splits=[{"method": row.payment_method, "amount": str(row.amount)}],
        note=f"Recorded from recurring schedule ({row.frequency})",
    )
    row.next_due_date = add_recurrence(row.next_due_date, row.frequency)
    db.add(expense)
    db.commit()
    db.refresh(expense)
    return {"message": "Payment recorded", "expense": expense_to_dict(expense), "next_due_date": row.next_due_date.isoformat()}


@app.delete("/api/recurring/{recurring_id}")
def delete_recurring(recurring_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(RecurringTransaction).filter(RecurringTransaction.id == recurring_id, RecurringTransaction.owner_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Recurring bill not found")
    db.delete(row)
    db.commit()
    return {"message": "Recurring bill deleted"}


@app.get("/api/goals")
def list_savings_goals(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(SavingsGoal).filter(SavingsGoal.owner_id == user.id).order_by(SavingsGoal.created_at.desc()).all()
    return [{
        "id": row.id, "name": row.name, "target_amount": float(row.target_amount),
        "saved_amount": float(row.saved_amount), "remaining_amount": max(0, round(float(row.target_amount) - float(row.saved_amount), 2)),
        "progress_percent": round(min(100, float(row.saved_amount) / float(row.target_amount) * 100), 1) if row.target_amount else 0,
        "target_date": row.target_date.isoformat() if row.target_date else None,
    } for row in rows]


@app.post("/api/goals", status_code=201)
def create_savings_goal(payload: SavingsGoalInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = SavingsGoal(owner_id=user.id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "target_amount": float(row.target_amount), "saved_amount": float(row.saved_amount), "target_date": row.target_date.isoformat() if row.target_date else None}


@app.post("/api/goals/{goal_id}/contributions")
def contribute_to_goal(goal_id: int, payload: SavingsContributionInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(SavingsGoal).filter(SavingsGoal.id == goal_id, SavingsGoal.owner_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Savings goal not found")
    row.saved_amount = min(float(row.target_amount), float(row.saved_amount) + float(payload.amount))
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "target_amount": float(row.target_amount), "saved_amount": float(row.saved_amount), "remaining_amount": max(0, round(float(row.target_amount) - float(row.saved_amount), 2)), "progress_percent": round(min(100, float(row.saved_amount) / float(row.target_amount) * 100), 1)}


@app.delete("/api/goals/{goal_id}")
def delete_savings_goal(goal_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(SavingsGoal).filter(SavingsGoal.id == goal_id, SavingsGoal.owner_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Savings goal not found")
    db.delete(row)
    db.commit()
    return {"message": "Savings goal deleted"}


@app.post("/api/shares", status_code=201)
def create_shared_report(
    period: Literal["day", "week", "month", "year"] = Query(default="month"),
    on_date: date = Query(default_factory=date.today, alias="date"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create an immutable, read-only report snapshot accessible by an unguessable link."""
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

    items = [item for item in get_user_expenses(db, user, start, end) if item.transaction_type == "expense"]
    total = round(sum(float(item.amount) for item in items), 2)
    category_totals = defaultdict(float)
    daily_totals = defaultdict(float)
    for item in items:
        category_totals[item.category] += float(item.amount)
        daily_totals[item.expense_date.isoformat()] += float(item.amount)

    snapshot = {
        "owner_name": user.name.split()[0] if user.name else "A YEARLY user",
        "period": period,
        "label": label,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "generated_at": datetime.utcnow().isoformat() + "Z",
        "total": total,
        "count": len(items),
        "average": round(total / len(items), 2) if items else 0,
        "top_categories": [
            {"category": name, "total": round(amount, 2)}
            for name, amount in sorted(category_totals.items(), key=lambda row: row[1], reverse=True)
        ],
        "daily_breakdown": [
            {"date": day, "total": round(amount, 2)}
            for day, amount in sorted(daily_totals.items())
        ],
        # Deliberately omit private notes, email addresses and account identifiers.
        "expenses": [
            {
                "title": item.title,
                "amount": float(item.amount),
                "category": item.category,
                "expense_date": item.expense_date.isoformat(),
                "payment_method": item.payment_method,
            }
            for item in items
        ],
    }

    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    shared = SharedReport(
        owner_id=user.id,
        token_hash=token_hash,
        period=period,
        label=label,
        snapshot=snapshot,
    )
    db.add(shared)
    db.commit()
    db.refresh(shared)
    return {"id": shared.id, "token": raw_token, "period": period, "label": label, "created_at": shared.created_at.isoformat()}


@app.get("/api/public/shares/{token}")
def get_public_shared_report(token: str, response: Response, db: Session = Depends(get_db)):
    """Public read-only access: the bearer token is the only permission required."""
    if not token or len(token) > 128:
        raise HTTPException(status_code=404, detail="This shared report is unavailable")
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    shared = db.query(SharedReport).filter(
        SharedReport.token_hash == token_hash,
        SharedReport.revoked_at.is_(None),
    ).first()
    if not shared:
        raise HTTPException(status_code=404, detail="This shared report is unavailable or has been revoked")
    response.headers["Cache-Control"] = "no-store, max-age=0"
    response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
    return shared.snapshot


@app.get("/api/shares")
def list_shared_reports(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    reports = db.query(SharedReport).filter(
        SharedReport.owner_id == user.id
    ).order_by(SharedReport.created_at.desc()).limit(50).all()
    return [
        {"id": item.id, "period": item.period, "label": item.label, "created_at": item.created_at.isoformat(), "revoked": item.revoked_at is not None}
        for item in reports
    ]


@app.delete("/api/shares/{share_id}")
def revoke_shared_report(share_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    shared = db.query(SharedReport).filter(
        SharedReport.id == share_id,
        SharedReport.owner_id == user.id,
    ).first()
    if not shared:
        raise HTTPException(status_code=404, detail="Shared report not found")
    if shared.revoked_at is None:
        shared.revoked_at = datetime.utcnow()
        db.commit()
    return {"message": "Shared report link revoked"}


@app.get("/")
def root():
    return {"name": "Yearly Expense Journal API", "docs": "/docs", "health": "/api/health"}
