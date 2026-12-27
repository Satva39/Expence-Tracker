import { useEffect, useMemo, useRef, useState } from "react";
import { X, CalendarDays, IndianRupee, Wallet, ChevronLeft, ChevronRight, Check, CreditCard, AlertCircle, Sparkles } from "lucide-react";
import { api } from "../api";

const expenseCategories = ["Food", "Transport", "Shopping", "Bills", "Education", "Health", "Entertainment", "Travel", "Other"];
const incomeCategories = ["Salary", "Business", "Gift", "Investment", "Other income"];
const methods = ["UPI", "Cash", "Card", "Bank transfer", "Other"];
const MIN_EXPENSE_DATE = "2026-12-01";
const now = new Date();
const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const suggestedDate = localToday < MIN_EXPENSE_DATE ? MIN_EXPENSE_DATE : localToday;

function startingSplits(expense) {
  if (expense?.payment_splits?.length) {
    return expense.payment_splits.map((split) => ({ method: split.method, amount: String(split.amount) }));
  }
  const method = methods.includes(expense?.payment_method) ? expense.payment_method : "UPI";
  return [{ method, amount: expense ? String(expense.amount) : "" }];
}

export default function ExpenseModal({ expense, onClose, onSaved }) {
  const [form, setForm] = useState({
    transaction_type: expense?.transaction_type || "expense",
    title: expense?.title || "",
    amount: expense?.amount ?? "",
    category: expense?.category || "Food",
    expense_date: expense?.expense_date || suggestedDate,
    payment_splits: startingSplits(expense),
    note: expense?.note || "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [quickText, setQuickText] = useState("");
  const [customCategories, setCustomCategories] = useState([]);
  const categories = [...(form.transaction_type === "income" ? incomeCategories : expenseCategories), ...customCategories];
  const [calendarOpen, setCalendarOpen] = useState(false);
  const datePickerRef = useRef(null);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const value = new Date(`${expense?.expense_date || suggestedDate}T00:00:00`);
    return new Date(value.getFullYear(), value.getMonth(), 1);
  });

  useEffect(() => {
    let active = true;
    api(`/api/categories?transaction_type=${form.transaction_type}`)
      .then((rows) => { if (active) setCustomCategories(rows.filter((row) => row.custom).map((row) => row.name)); })
      .catch(() => { if (active) setCustomCategories([]); });
    return () => { active = false; };
  }, [form.transaction_type]);

  useEffect(() => {
    const handler = (event) => {
      if (event.key !== "Escape") return;
      if (calendarOpen) setCalendarOpen(false);
      else onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [calendarOpen, onClose]);

  useEffect(() => {
    if (!calendarOpen) return undefined;
    const handleOutsidePointer = (event) => {
      if (datePickerRef.current && !datePickerRef.current.contains(event.target)) {
        setCalendarOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleOutsidePointer);
    return () => document.removeEventListener("pointerdown", handleOutsidePointer);
  }, [calendarOpen]);

  const update = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === "amount" && current.payment_splits.length === 1
        ? { payment_splits: [{ ...current.payment_splits[0], amount: value }] }
        : {}),
    }));
  };

  function changeTransactionType(transactionType) {
    setForm((current) => ({
      ...current,
      transaction_type: transactionType,
      category: transactionType === "income" ? "Salary" : "Food",
    }));
  }

  function fillFromQuickText() {
    const raw = quickText.trim();
    if (!raw) { setError("Type a short transaction, such as Coffee 250 yesterday via UPI."); return; }
    const amountMatch = raw.match(/(?:^|\s|₹|rs\.?\s*|inr\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d/-])/i);
    const amount = amountMatch ? Number(amountMatch[1].replaceAll(",", "")) : NaN;
    if (!Number.isFinite(amount) || amount <= 0) { setError("I could not find a valid amount in that text."); return; }

    const paymentMethod = ["Bank transfer", "UPI", "Cash", "Card", "Other"].find((method) => new RegExp(`\\b${method.replace(" ", "\\s+")}\\b`, "i").test(raw)) || "UPI";
    const incomeWords = /\b(salary|freelance|client payment|business income|gift received|investment return|dividend)\b/i.test(raw);
    const transactionType = incomeWords ? "income" : "expense";
    const categoryRules = transactionType === "income" ? [
      [/\b(salary|payroll)\b/i, "Salary"],
      [/\b(business|freelance|client)\b/i, "Business"],
      [/\bgift\b/i, "Gift"],
      [/\b(investment|dividend)\b/i, "Investment"],
    ] : [
      [/\b(coffee|lunch|dinner|breakfast|food|tea|pizza|restaurant|grocery|groceries|snack)\b/i, "Food"],
      [/\b(uber|ola|petrol|fuel|taxi|bus|train|metro|transport)\b/i, "Transport"],
      [/\b(shopping|amazon|clothes|clothing|shoes)\b/i, "Shopping"],
      [/\b(electricity|internet|rent|recharge|bill|subscription)\b/i, "Bills"],
      [/\b(book|course|tuition|school|college|exam)\b/i, "Education"],
      [/\b(medicine|doctor|pharmacy|hospital)\b/i, "Health"],
      [/\b(movie|game|cinema|concert)\b/i, "Entertainment"],
      [/\b(hotel|flight|trip|travel)\b/i, "Travel"],
    ];
    const category = categoryRules.find(([pattern]) => pattern.test(raw))?.[1] || (transactionType === "income" ? "Other income" : "Other");

    const today = new Date();
    const targetDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (/\byesterday\b/i.test(raw)) targetDate.setDate(targetDate.getDate() - 1);
    else if (/\btomorrow\b/i.test(raw)) targetDate.setDate(targetDate.getDate() + 1);
    const isoMatch = raw.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    const localMatch = raw.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
    let pickedDate = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, "0")}-${String(targetDate.getDate()).padStart(2, "0")}`;
    if (isoMatch) pickedDate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    else if (localMatch) pickedDate = `${localMatch[3]}-${String(localMatch[2]).padStart(2, "0")}-${String(localMatch[1]).padStart(2, "0")}`;
    if (pickedDate < MIN_EXPENSE_DATE) { setError("The parsed date is earlier than 1 December 2026. Choose a supported date."); return; }

    let title = raw
      .replace(amountMatch[0], " ")
      .replace(/\bvia\b/ig, " ")
      .replace(/\b(bank\s+transfer|upi|cash|card|other)\b/ig, " ")
      .replace(/\b(today|yesterday|tomorrow)\b/ig, " ")
      .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, " ")
      .replace(/\b\d{1,2}[/-]\d{1,2}[/-]20\d{2}\b/g, " ")
      .replace(/\b(?:₹|rs\.?|inr)\b/ig, " ")
      .replace(/[|,;]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    title = title.replace(/^(?:at|for|on)\s+/i, "").slice(0, 120) || category;

    setForm((current) => ({
      ...current,
      transaction_type: transactionType,
      title,
      amount: String(amount),
      category,
      expense_date: pickedDate,
      payment_splits: [{ method: paymentMethod, amount: String(amount) }],
    }));
    setCalendarMonth(new Date(`${pickedDate}T00:00:00`));
    setError("");
  }

  function toggleMethod(method, checked) {
    setForm((current) => {
      let next = checked
        ? [...current.payment_splits, { method, amount: "" }]
        : current.payment_splits.filter((split) => split.method !== method);
      if (!next.length) next = [{ method: "UPI", amount: current.amount === "" ? "" : String(current.amount) }];
      if (next.length === 1) next = [{ ...next[0], amount: current.amount === "" ? "" : String(current.amount) }];
      return { ...current, payment_splits: next };
    });
  }

  function changeSplitAmount(method, amount) {
    setForm((current) => ({
      ...current,
      payment_splits: current.payment_splits.map((split) => split.method === method ? { ...split, amount } : split),
    }));
  }

  const selectedDate = new Date(`${form.expense_date}T00:00:00`);
  const monthStart = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const minimumMonth = new Date(2026, 11, 1);
  const canGoPrevious = monthStart > minimumMonth;
  const firstWeekday = monthStart.getDay();
  const daysInMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
  const calendarCells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
  while (calendarCells.length % 7) calendarCells.push(null);
  const isoDay = (day) => `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const monthLabel = calendarMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  const splitTotal = useMemo(() => form.payment_splits.reduce((sum, split) => sum + (Number(split.amount) || 0), 0), [form.payment_splits]);
  const expenseAmount = Number(form.amount) || 0;
  const splitDifference = Math.round((expenseAmount - splitTotal) * 100) / 100;
  const validSplits = form.payment_splits.length > 0
    && form.payment_splits.every((split) => Number(split.amount) > 0)
    && Math.abs(splitDifference) < 0.01;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (form.expense_date < MIN_EXPENSE_DATE) throw new Error("Choose a date from 1 December 2026 onward.");
      if (!validSplits) throw new Error("Split payment amounts must add up exactly to the expense total.");
      const payload = {
        transaction_type: form.transaction_type,
        title: form.title,
        amount: expenseAmount,
        category: form.category,
        expense_date: form.expense_date,
        payment_method: form.payment_splits[0].method,
        payment_splits: form.payment_splits.map((split) => ({ method: split.method, amount: Number(split.amount) })),
        note: form.note,
      };
      await api(expense ? `/api/expenses/${expense.id}` : "/api/expenses", {
        method: expense ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="expense-modal" role="dialog" aria-modal="true" aria-labelledby="expense-modal-title">
        <div className="modal-heading"><div><span className="eyebrow">THE LITTLE DETAILS ADD UP</span><h2 id="expense-modal-title">{expense ? "Edit transaction" : "Add a transaction"}</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
        <form onSubmit={submit} className="expense-form">
          <div className="quick-add-box">
            <label className="field-label">Quick add from text<input className="plain-input" value={quickText} onChange={(event) => setQuickText(event.target.value)} placeholder="Coffee 250 yesterday via UPI" /></label>
            <button className="outline-button" type="button" onClick={fillFromQuickText}><Sparkles size={14} /> Fill fields</button>
            <small>Recognizes common categories, amount, date words and payment method. Review the fields before saving.</small>
          </div>
          <div className="transaction-type-switch" role="group" aria-label="Transaction type"><button type="button" className={form.transaction_type === "expense" ? "type-active" : ""} onClick={() => changeTransactionType("expense")}>Expense</button><button type="button" className={form.transaction_type === "income" ? "type-active" : ""} onClick={() => changeTransactionType("income")}>Income</button></div>
          <div className="form-row amount-date-row">
            <label className="field-label amount-primary-field">Amount (₹)<div className="amount-input"><IndianRupee size={18} /><input name="amount" type="number" min="0.01" max="9999999999.99" step="0.01" placeholder="0.00" value={form.amount} onChange={update} required /></div></label>
            <div className="field-label date-field">
              <span>Date</span>
              <div className="date-picker-wrap" ref={datePickerRef}>
                <div className="date-input date-trigger">
                  <CalendarDays size={16} aria-hidden="true" />
                  <button
                    type="button"
                    className="date-open-button"
                    aria-haspopup="dialog"
                    aria-expanded={calendarOpen}
                    aria-controls="yearly-expense-calendar"
                    onClick={() => setCalendarOpen((open) => !open)}
                  >
                    <span>{selectedDate.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>
                    <span className="date-hint">{calendarOpen ? "Close calendar" : "Pick a day"}</span>
                  </button>
                </div>
                <small className="date-range-note">Available from 1 Dec 2026 onward</small>
                {calendarOpen && (
                  <div className="yearly-calendar" id="yearly-expense-calendar" role="dialog" aria-label={`Choose expense date, ${monthLabel}`}>
                    <div className="calendar-head">
                      <button type="button" aria-label="Previous month" disabled={!canGoPrevious} onClick={() => canGoPrevious && setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}><ChevronLeft size={17}/></button>
                      <strong>{monthLabel}</strong>
                      <button type="button" aria-label="Next month" onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}><ChevronRight size={17}/></button>
                    </div>
                    <div className="calendar-weekdays">{["S","M","T","W","T","F","S"].map((day, index) => <span key={`${day}-${index}`}>{day}</span>)}</div>
                    <div className="calendar-days">{calendarCells.map((day, index) => {
                      if (!day) return <span key={index} aria-hidden="true" />;
                      const value = isoDay(day);
                      const disabled = value < MIN_EXPENSE_DATE;
                      return <button type="button" key={value} disabled={disabled} aria-pressed={value === form.expense_date} aria-label={new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })} className={`${value === form.expense_date ? "calendar-selected" : ""} ${value === localToday ? "calendar-today" : ""}`} onClick={() => { setForm((current) => ({ ...current, expense_date: value })); setCalendarOpen(false); }}><span>{day}</span>{value === localToday && <i>today</i>}</button>;
                    })}</div>
                    <div className="calendar-foot">
                      <span><i/> Today</span>
                      <button type="button" onClick={() => { setForm((current) => ({ ...current, expense_date: suggestedDate })); setCalendarMonth(new Date(`${suggestedDate}T00:00:00`)); setCalendarOpen(false); }}><Check size={13}/> Jump to today</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          <label className="field-label">{form.transaction_type === "income" ? "Where did it come from?" : "What was it for?"}<input className="plain-input" name="title" placeholder="e.g. Lunch with friends" value={form.title} onChange={update} maxLength={120} required /></label>
          <div className="form-row">
            <label className="field-label">Category<select className="plain-input" name="category" value={form.category} onChange={update}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>
          <section className="payment-split-section">
            <div className="payment-split-heading"><div><strong>{form.transaction_type === "income" ? "How did you receive it?" : "How did you pay?"}</strong><span>Choose one or more methods and split the amount.</span></div><CreditCard size={18}/></div>
            <div className="payment-method-options">{methods.map((method) => {
              const selected = form.payment_splits.some((split) => split.method === method);
              return <label key={method} className={`payment-method-option ${selected ? "is-selected" : ""}`}><input type="checkbox" checked={selected} onChange={(event) => toggleMethod(method, event.target.checked)} /><span className="payment-method-check"><Check size={12}/></span><span>{method}</span></label>;
            })}</div>
            <div className="payment-splits-list">{form.payment_splits.map((split) => <label className="payment-split-row" key={split.method}><span>{split.method}</span><div className="split-amount-input"><span>₹</span><input type="number" min="0.01" step="0.01" max="9999999999.99" value={split.amount} onChange={(event) => changeSplitAmount(split.method, event.target.value)} placeholder="0.00" required /></div></label>)}</div>
            <div className={`payment-split-total ${validSplits ? "is-balanced" : "is-unbalanced"}`}><span>Payment split total</span><strong>{splitTotal.toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 })} <small>/ {expenseAmount.toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 })}</small></strong></div>
            {!validSplits && expenseAmount > 0 && <div className="payment-split-hint"><AlertCircle size={13}/>{form.payment_splits.some((split) => Number(split.amount) <= 0) ? "Enter the amount paid with each selected method." : splitDifference > 0 ? `Allocate another ₹${splitDifference.toFixed(2)} to the selected methods.` : `Reduce the split by ₹${Math.abs(splitDifference).toFixed(2)} so it matches the expense.`}</div>}
          </section>
          <label className="field-label">A note (optional)<textarea className="plain-input note-input" name="note" placeholder="Add a little context…" value={form.note} onChange={update} maxLength={1000} rows={2} /></label>
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions"><span><Wallet size={14} /> Saved to your private money journal</span><button className="primary-button" disabled={busy || !validSplits}>{busy ? "Saving…" : expense ? "Save changes" : `Add ${form.transaction_type}`}</button></div>
        </form>
      </section>
    </div>
  );
}
