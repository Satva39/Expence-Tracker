from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

EXPENSE_CATEGORIES = {"Food", "Transport", "Shopping", "Bills", "Education", "Health", "Entertainment", "Travel", "Other"}
INCOME_CATEGORIES = {"Salary", "Business", "Gift", "Investment", "Other income"}
CATEGORIES = EXPENSE_CATEGORIES | INCOME_CATEGORIES
PAYMENT_METHODS = {"UPI", "Cash", "Card", "Bank transfer", "Other"}
MIN_EXPENSE_DATE = date(2026, 12, 1)

class PaymentSplitInput(BaseModel):
    method: str
    amount: Decimal = Field(gt=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)

    @field_validator("method")
    @classmethod
    def valid_method(cls, value: str) -> str:
        if value not in PAYMENT_METHODS:
            raise ValueError("Choose a valid payment method")
        return value

class PaymentSplitOutput(BaseModel):
    method: str
    amount: Decimal

class RegisterInput(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Please enter a name with at least two characters")
        return cleaned

class LoginInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

class UserOutput(BaseModel):
    id: int
    name: str
    email: EmailStr
    model_config = ConfigDict(from_attributes=True)

class ExpenseInput(BaseModel):
    transaction_type: str = "expense"
    title: str = Field(min_length=1, max_length=120)
    amount: Decimal = Field(gt=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)
    category: str
    expense_date: date
    payment_method: str = "UPI"
    payment_splits: list[PaymentSplitInput] | None = None
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A title is required")
        return cleaned

    @field_validator("transaction_type")
    @classmethod
    def valid_transaction_type(cls, value: str) -> str:
        if value not in {"expense", "income"}:
            raise ValueError("Choose expense or income")
        return value

    @field_validator("category")
    @classmethod
    def clean_category(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Choose a category")
        if len(cleaned) > 40:
            raise ValueError("Category names must be 40 characters or fewer")
        return cleaned

    @field_validator("payment_method")
    @classmethod
    def valid_payment_method(cls, value: str) -> str:
        # "Multiple" is the canonical stored/display value when payment_splits
        # contains more than one actual method. The model validator below checks
        # the splits and normalizes this field before persistence.
        if value not in PAYMENT_METHODS and value != "Multiple":
            raise ValueError("Choose a valid payment method")
        return value

    @field_validator("expense_date")
    @classmethod
    def supported_date_range(cls, value: date) -> date:
        if value < MIN_EXPENSE_DATE:
            raise ValueError("Expenses can be added from 1 December 2026 onward")
        if value.year > 2100:
            raise ValueError("Choose a date on or before 31 December 2100")
        return value

    @model_validator(mode="after")
    def validate_payment_splits(self):
        if self.transaction_type == "income" and self.category in EXPENSE_CATEGORIES:
            raise ValueError("Choose an income category")
        if self.transaction_type == "expense" and self.category in INCOME_CATEGORIES:
            raise ValueError("Choose an expense category")
        splits = self.payment_splits or [PaymentSplitInput(method=self.payment_method, amount=self.amount)]
        methods = [split.method for split in splits]
        if len(methods) != len(set(methods)):
            raise ValueError("Each payment method can only be selected once")
        split_total = sum((split.amount for split in splits), Decimal("0.00"))
        if split_total != self.amount:
            raise ValueError("Payment amounts must add up exactly to the expense total")
        self.payment_splits = splits
        self.payment_method = methods[0] if len(methods) == 1 else "Multiple"
        return self

class ExpenseOutput(BaseModel):
    id: int
    title: str
    transaction_type: str = "expense"
    amount: Decimal
    category: str
    expense_date: date
    payment_method: str
    payment_splits: list[PaymentSplitOutput] | None = None
    note: str | None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class CategoryInput(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    transaction_type: str = "expense"
    icon: str = Field(default="✦", min_length=1, max_length=4)
    color: str = Field(default="#A4A9A8", pattern="^#[0-9A-Fa-f]{6}$")

    @field_validator("name")
    @classmethod
    def clean_category_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A category name is required")
        return cleaned

    @field_validator("transaction_type")
    @classmethod
    def valid_category_type(cls, value: str) -> str:
        if value not in {"expense", "income"}:
            raise ValueError("Category type must be expense or income")
        return value


class BudgetInput(BaseModel):
    category: str = Field(min_length=1, max_length=40)
    limit_amount: Decimal = Field(gt=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)
    year: int = Field(ge=2026, le=2100)
    month: int = Field(ge=1, le=12)

    @field_validator("category")
    @classmethod
    def clean_budget_category(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A category is required")
        if len(cleaned) > 40:
            raise ValueError("Category names must be 40 characters or fewer")
        return cleaned


class RecurringInput(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    amount: Decimal = Field(gt=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)
    category: str = Field(min_length=1, max_length=40)
    payment_method: str = "UPI"
    frequency: str = Field(pattern="^(weekly|monthly|yearly)$")
    next_due_date: date

    @field_validator("title", "category")
    @classmethod
    def clean_recurring_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field is required")
        return cleaned

    @field_validator("payment_method")
    @classmethod
    def valid_recurring_payment_method(cls, value: str) -> str:
        if value not in PAYMENT_METHODS:
            raise ValueError("Choose a valid payment method")
        return value

    @field_validator("next_due_date")
    @classmethod
    def valid_recurring_date(cls, value: date) -> date:
        if value < MIN_EXPENSE_DATE:
            raise ValueError("Recurring dates must start from 1 December 2026")
        if value > date(2100, 12, 31):
            raise ValueError("Choose a recurring date on or before 31 December 2100")
        return value


class SavingsGoalInput(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    target_amount: Decimal = Field(gt=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)
    saved_amount: Decimal = Field(default=Decimal("0.00"), ge=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)
    target_date: date | None = None

    @field_validator("name")
    @classmethod
    def clean_goal_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("A goal name is required")
        return cleaned

    @model_validator(mode="after")
    def validate_saved_amount(self):
        if self.saved_amount > self.target_amount:
            raise ValueError("Already saved cannot be greater than the target amount")
        return self


class SavingsContributionInput(BaseModel):
    amount: Decimal = Field(gt=0, le=Decimal("9999999999.99"), max_digits=12, decimal_places=2)
