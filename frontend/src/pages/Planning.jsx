import { useEffect, useState } from "react";
import { CalendarClock, Check, CircleDollarSign, Plus, Target, Trash2, WalletCards } from "lucide-react";
import { api, money, shortDate } from "../api";

const baseCategories = ["Food", "Transport", "Shopping", "Bills", "Education", "Health", "Entertainment", "Travel", "Other"];
const methods = ["UPI", "Cash", "Card", "Bank transfer", "Other"];
const today = () => {
  const value = new Date();
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
};

export default function Planning({ notify }) {
  const [budgets, setBudgets] = useState([]);
  const [recurring, setRecurring] = useState([]);
  const [goals, setGoals] = useState([]);
  const [categoryRows, setCategoryRows] = useState([]);
  const [categories, setCategories] = useState(baseCategories);
  const [categoryForm, setCategoryForm] = useState({ name: "", transaction_type: "expense", icon: "✦", color: "#A4A9A8" });
  const [loading, setLoading] = useState(true);
  const [budgetForm, setBudgetForm] = useState({ category: "Food", limit_amount: "", month: String(new Date().getMonth() + 1), year: String(new Date().getFullYear()) });
  const [billForm, setBillForm] = useState({ title: "", amount: "", category: "Bills", payment_method: "UPI", frequency: "monthly", next_due_date: today() < "2026-12-01" ? "2026-12-01" : today() });
  const [goalForm, setGoalForm] = useState({ name: "", target_amount: "", saved_amount: "0", target_date: "" });
  const [contributions, setContributions] = useState({});
  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [budgetRows, billRows, goalRows, categoryRowsResult] = await Promise.all([
        api(`/api/budgets?year=${budgetForm.year}&month=${budgetForm.month}`),
        api("/api/recurring"),
        api("/api/goals"),
        api("/api/categories"),
      ]);
      setBudgets(budgetRows);
      setRecurring(billRows);
      setGoals(goalRows);
      setCategoryRows(categoryRowsResult);
      setCategories(categoryRowsResult.filter((item) => item.transaction_type === "expense").map((item) => item.name));
    } catch (error) {
      notify(error.message, "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAll(); }, [budgetForm.month, budgetForm.year]);

  async function saveBudget(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api("/api/budgets", { method: "POST", body: JSON.stringify({ ...budgetForm, month: Number(budgetForm.month), year: Number(budgetForm.year), limit_amount: Number(budgetForm.limit_amount) }) });
      setBudgetForm((current) => ({ ...current, limit_amount: "" }));
      await loadAll();
      notify("Monthly budget saved");
    } catch (error) { notify(error.message, "error"); }
    finally { setSaving(false); }
  }

  async function removeBudget(id) {
    try { await api(`/api/budgets/${id}`, { method: "DELETE" }); await loadAll(); notify("Budget removed"); }
    catch (error) { notify(error.message, "error"); }
  }

  async function createBill(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api("/api/recurring", { method: "POST", body: JSON.stringify({ ...billForm, amount: Number(billForm.amount) }) });
      setBillForm((current) => ({ ...current, title: "", amount: "" }));
      await loadAll();
      notify("Recurring bill added");
    } catch (error) { notify(error.message, "error"); }
    finally { setSaving(false); }
  }

  async function recordBill(id) {
    try { await api(`/api/recurring/${id}/record`, { method: "POST" }); await loadAll(); notify("Bill recorded as an expense and next due date advanced"); }
    catch (error) { notify(error.message, "error"); }
  }

  async function removeBill(id) {
    try { await api(`/api/recurring/${id}`, { method: "DELETE" }); await loadAll(); notify("Recurring bill removed"); }
    catch (error) { notify(error.message, "error"); }
  }

  async function createGoal(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api("/api/goals", { method: "POST", body: JSON.stringify({ ...goalForm, target_amount: Number(goalForm.target_amount), saved_amount: Number(goalForm.saved_amount || 0), target_date: goalForm.target_date || null }) });
      setGoalForm({ name: "", target_amount: "", saved_amount: "0", target_date: "" });
      await loadAll();
      notify("Savings goal created");
    } catch (error) { notify(error.message, "error"); }
    finally { setSaving(false); }
  }

  async function addContribution(goalId) {
    const amount = Number(contributions[goalId]);
    if (!Number.isFinite(amount) || amount <= 0) { notify("Enter a contribution greater than zero", "error"); return; }
    try {
      await api(`/api/goals/${goalId}/contributions`, { method: "POST", body: JSON.stringify({ amount }) });
      setContributions((current) => ({ ...current, [goalId]: "" }));
      await loadAll();
      notify("Savings contribution added");
    } catch (error) { notify(error.message, "error"); }
  }

  async function removeGoal(id) {
    try { await api(`/api/goals/${id}`, { method: "DELETE" }); await loadAll(); notify("Savings goal removed"); }
    catch (error) { notify(error.message, "error"); }
  }

  async function createCategory(event) {
    event.preventDefault();
    try {
      await api("/api/categories", { method: "POST", body: JSON.stringify(categoryForm) });
      setCategoryForm((current) => ({ ...current, name: "" }));
      await loadAll();
      notify("Custom category created");
    } catch (error) { notify(error.message, "error"); }
  }

  async function removeCategory(id) {
    try {
      await api(`/api/categories/${id}`, { method: "DELETE" });
      await loadAll();
      notify("Custom category deleted");
    } catch (error) { notify(error.message, "error"); }
  }

  return (
    <div className="page-content">
      <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> PLAN AHEAD</div><h1>Give your money <em>a direction.</em></h1><p>Set category limits, keep track of upcoming bills and build toward savings goals.</p></div></div>

      <div className="planning-grid">
        <section className="panel planning-card">
          <div className="panel-heading"><div><span className="eyebrow">MONTHLY LIMITS</span><h2>Category budgets</h2><p>Progress turns amber at 80% and red when you pass the limit.</p></div><WalletCards size={19} /></div>
          <form className="planning-form" onSubmit={saveBudget}>
            <label className="field-label">Category<select className="plain-input" value={budgetForm.category} onChange={(event) => setBudgetForm((s) => ({ ...s, category: event.target.value }))}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="field-label">Monthly limit (₹)<input className="plain-input" type="number" min="1" step="0.01" value={budgetForm.limit_amount} onChange={(event) => setBudgetForm((s) => ({ ...s, limit_amount: event.target.value }))} required /></label>
            <div className="planning-form-row"><label className="field-label">Month<select className="plain-input" value={budgetForm.month} onChange={(event) => setBudgetForm((s) => ({ ...s, month: event.target.value }))}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(2000, index, 1).toLocaleString("en-IN", { month: "long" })}</option>)}</select></label><label className="field-label">Year<input className="plain-input" type="number" min="2026" max="2100" value={budgetForm.year} onChange={(event) => setBudgetForm((s) => ({ ...s, year: event.target.value }))} /></label></div>
            <button className="primary-button" disabled={saving}><Plus size={15} /> Save budget</button>
          </form>
          <div className="planning-list">
            {loading ? <div className="loading-state">Loading budgets…</div> : budgets.length ? budgets.map((item) => <div className="budget-item" key={item.id}>
              <div className="planning-item-top"><strong>{item.category}</strong><span>{money(item.spent_amount)} / {money(item.limit_amount)}</span></div>
              <div className={`planning-progress ${item.progress_percent >= 100 ? "is-over" : item.progress_percent >= 80 ? "is-warning" : ""}`}><span style={{ width: `${Math.min(item.progress_percent, 100)}%` }} /></div>
              <div className="planning-item-foot"><small>{item.progress_percent.toFixed(1)}% used</small><small>{item.remaining_amount >= 0 ? `${money(item.remaining_amount)} left` : `${money(Math.abs(item.remaining_amount))} over budget`}</small><button className="row-action danger-action" onClick={() => removeBudget(item.id)} title="Remove budget"><Trash2 size={13} /></button></div>
            </div>) : <p className="planning-empty">No budget for this month yet.</p>}
          </div>
        </section>

        <section className="panel planning-card">
          <div className="panel-heading"><div><span className="eyebrow">FUTURE PAYMENTS</span><h2>Recurring bills</h2><p>Track subscriptions and repeating bills. Record a bill when you have paid it.</p></div><CalendarClock size={19} /></div>
          <form className="planning-form" onSubmit={createBill}>
            <label className="field-label">Bill or subscription<input className="plain-input" placeholder="e.g. Internet bill" maxLength="120" value={billForm.title} onChange={(event) => setBillForm((s) => ({ ...s, title: event.target.value }))} required /></label>
            <div className="planning-form-row"><label className="field-label">Amount (₹)<input className="plain-input" type="number" min="0.01" step="0.01" value={billForm.amount} onChange={(event) => setBillForm((s) => ({ ...s, amount: event.target.value }))} required /></label><label className="field-label">Frequency<select className="plain-input" value={billForm.frequency} onChange={(event) => setBillForm((s) => ({ ...s, frequency: event.target.value }))}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label></div>
            <div className="planning-form-row"><label className="field-label">Category<select className="plain-input" value={billForm.category} onChange={(event) => setBillForm((s) => ({ ...s, category: event.target.value }))}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field-label">Payment<select className="plain-input" value={billForm.payment_method} onChange={(event) => setBillForm((s) => ({ ...s, payment_method: event.target.value }))}>{methods.map((item) => <option key={item}>{item}</option>)}</select></label></div>
            <label className="field-label">Next due date<input className="plain-input" type="date" min="2026-12-01" value={billForm.next_due_date} onChange={(event) => setBillForm((s) => ({ ...s, next_due_date: event.target.value }))} required /></label>
            <button className="primary-button" disabled={saving}><Plus size={15} /> Add recurring bill</button>
          </form>
          <div className="planning-list">
            {loading ? <div className="loading-state">Loading bills…</div> : recurring.length ? recurring.map((item) => <div className="recurring-item" key={item.id}>
              <div className="planning-item-top"><div><strong>{item.title}</strong><small>{item.category} · {item.frequency}</small></div><b>{money(item.amount)}</b></div>
              <div className="recurring-due">{item.days_until_due < 0 ? `${Math.abs(item.days_until_due)} days overdue` : item.days_until_due === 0 ? "Due today" : `Due in ${item.days_until_due} days`} · {shortDate(item.next_due_date)}</div>
              <div className="recurring-actions"><button className="outline-button" onClick={() => recordBill(item.id)}><Check size={14} /> Record paid</button><button className="row-action danger-action" onClick={() => removeBill(item.id)} title="Remove bill"><Trash2 size={13} /></button></div>
            </div>) : <p className="planning-empty">No upcoming bills. Add a recurring payment above.</p>}
          </div>
        </section>

        <section className="panel planning-card planning-goals-card">
          <div className="panel-heading"><div><span className="eyebrow">SAVE WITH INTENTION</span><h2>Savings goals</h2><p>Create a target and add contributions as you save.</p></div><Target size={19} /></div>
          <form className="planning-form goal-form" onSubmit={createGoal}>
            <label className="field-label">Goal name<input className="plain-input" placeholder="e.g. New laptop" maxLength="100" value={goalForm.name} onChange={(event) => setGoalForm((s) => ({ ...s, name: event.target.value }))} required /></label>
            <div className="planning-form-row"><label className="field-label">Target (₹)<input className="plain-input" type="number" min="0.01" step="0.01" value={goalForm.target_amount} onChange={(event) => setGoalForm((s) => ({ ...s, target_amount: event.target.value }))} required /></label><label className="field-label">Already saved (₹)<input className="plain-input" type="number" min="0" step="0.01" value={goalForm.saved_amount} onChange={(event) => setGoalForm((s) => ({ ...s, saved_amount: event.target.value }))} /></label></div>
            <label className="field-label">Target date (optional)<input className="plain-input" type="date" value={goalForm.target_date} onChange={(event) => setGoalForm((s) => ({ ...s, target_date: event.target.value }))} /></label>
            <button className="primary-button" disabled={saving}><Plus size={15} /> Create savings goal</button>
          </form>
          <div className="goals-grid">
            {loading ? <div className="loading-state">Loading goals…</div> : goals.length ? goals.map((goal) => <div className="goal-item" key={goal.id}>
              <div className="planning-item-top"><div><strong>{goal.name}</strong><small>{goal.target_date ? `Target · ${shortDate(goal.target_date)}` : "No target date"}</small></div><button className="row-action danger-action" onClick={() => removeGoal(goal.id)} title="Delete goal"><Trash2 size={13} /></button></div>
              <div className="goal-amount"><b>{money(goal.saved_amount)}</b><span>of {money(goal.target_amount)}</span></div>
              <div className="planning-progress goal-progress"><span style={{ width: `${goal.progress_percent}%` }} /></div>
              <div className="planning-item-foot"><small>{goal.progress_percent}% complete</small><small>{money(goal.remaining_amount)} to go</small></div>
              {goal.remaining_amount > 0 && <div className="goal-contribute"><input className="plain-input" type="number" min="0.01" step="0.01" max={goal.remaining_amount} placeholder="Contribution ₹" value={contributions[goal.id] || ""} onChange={(event) => setContributions((s) => ({ ...s, [goal.id]: event.target.value }))} /><button className="outline-button" onClick={() => addContribution(goal.id)}><CircleDollarSign size={14} /> Add</button></div>}
              {goal.remaining_amount <= 0 && <div className="goal-complete"><Check size={14} /> Goal reached</div>}
            </div>) : <p className="planning-empty">Your first savings goal can start here.</p>}
          </div>
        </section>

        <section className="panel planning-card custom-categories-card">
          <div className="panel-heading"><div><span className="eyebrow">MAKE IT YOURS</span><h2>Custom categories</h2><p>Create categories with their own icon and color.</p></div><Target size={19} /></div>
          <form className="planning-form category-form" onSubmit={createCategory}>
            <label className="field-label">Category name<input className="plain-input" value={categoryForm.name} maxLength={40} onChange={(event) => setCategoryForm((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Pet care" required /></label>
            <div className="planning-form-row"><label className="field-label">Applies to<select className="plain-input" value={categoryForm.transaction_type} onChange={(event) => setCategoryForm((current) => ({ ...current, transaction_type: event.target.value }))}><option value="expense">Expense</option><option value="income">Income</option></select></label><label className="field-label">Icon (emoji)<input className="plain-input category-icon-input" value={categoryForm.icon} maxLength={4} onChange={(event) => setCategoryForm((current) => ({ ...current, icon: event.target.value }))} /></label></div>
            <label className="field-label">Category color<input className="category-color-input" type="color" value={categoryForm.color} onChange={(event) => setCategoryForm((current) => ({ ...current, color: event.target.value }))} /></label>
            <button className="primary-button" disabled={!categoryForm.name.trim()}><Plus size={15} /> Create category</button>
          </form>
          <div className="custom-category-list">{categoryRows.filter((item) => item.custom).length ? categoryRows.filter((item) => item.custom).map((item) => <div className="custom-category-row" key={item.id}><span className="custom-category-icon" style={{ background: `${item.color}22`, color: item.color }}>{item.icon}</span><div><strong>{item.name}</strong><small>{item.transaction_type === "income" ? "Income category" : "Expense category"}</small></div><span className="custom-category-swatch" style={{ background: item.color }} /><button className="row-action danger-action" onClick={() => removeCategory(item.id)} title="Delete category" aria-label={`Delete ${item.name}`}><Trash2 size={14} /></button></div>) : <p className="planning-empty">No custom categories yet.</p>}</div>
        </section>
      </div>
    </div>
  );
}
