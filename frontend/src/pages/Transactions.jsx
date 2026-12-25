import { useEffect, useMemo, useState } from "react";
import { Download, Pencil, Plus, Search, Trash2, SlidersHorizontal } from "lucide-react";
import { api, money, shortDate, paymentLabel } from "../api";

const categories = ["All", "Food", "Transport", "Shopping", "Bills", "Education", "Health", "Entertainment", "Travel", "Other"];

export default function Transactions({ refreshVersion, onAdd, onEdit, notify }) {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (category !== "All") params.set("category", category);
      setItems(await api(`/api/expenses?${params.toString()}`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { const timer = setTimeout(load, 180); return () => clearTimeout(timer); }, [refreshVersion, search, category]);

  const total = useMemo(() => items.reduce((sum, item) => sum + Number(item.amount), 0), [items]);

  async function remove(item) {
    if (!window.confirm(`Delete “${item.title}” from your expense journal?`)) return;
    setDeleting(item.id);
    try {
      await api(`/api/expenses/${item.id}`, { method: "DELETE" });
      notify("Expense deleted");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(null);
    }
  }

  function exportCsv() {
    const header = ["Title", "Amount (INR)", "Category", "Date", "Payment breakdown", "Note"];
    const rows = items.map((item) => [item.title, item.amount, item.category, item.expense_date, paymentLabel(item), item.note || ""]);
    const csv = [header, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "yearly-expenses.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="page-content">
      <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR PERSONAL LEDGER</div><h1>Every entry, <em>in its place.</em></h1><p>A complete record of the things you spend on across every year.</p></div><button className="primary-button add-expense-btn" onClick={onAdd}><Plus size={18} /> Add expense</button></div>
      <div className="ledger-summary"><div><span>VISIBLE ENTRIES</span><strong>{items.length}</strong></div><div><span>VISIBLE TOTAL</span><strong>{money(total)}</strong></div><div className="ledger-summary-note"><SlidersHorizontal size={16} /> Your filters update this ledger instantly.</div></div>
      <section className="panel transactions-panel">
        <div className="filter-row"><div className="search-input"><Search size={17} /><input placeholder="Search expenses…" value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="filter-controls"><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">{categories.map((item) => <option key={item}>{item}</option>)}</select><button className="outline-button export-button" onClick={exportCsv} disabled={!items.length}><Download size={15} /> Export CSV</button></div></div>
        {error && <div className="inline-error">{error}</div>}
        {loading ? <div className="loading-state">Gathering your entries…</div> : items.length ? <div className="table-wrap"><table className="expense-table full-table"><thead><tr><th>DESCRIPTION</th><th>CATEGORY</th><th>DATE</th><th>PAYMENT</th><th className="amount-cell">AMOUNT</th><th className="action-cell">ACTIONS</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><strong>{item.title}</strong>{item.note && <small className="row-note">{item.note}</small>}</td><td><span className="category-chip">{item.category}</span></td><td>{shortDate(item.expense_date)}</td><td className="payment-cell">{paymentLabel(item)}</td><td className="amount-cell amount-text">{money(item.amount)}</td><td className="action-cell"><button className="row-action" title="Edit" onClick={() => onEdit(item)}><Pencil size={15} /></button><button className="row-action danger-action" title="Delete" disabled={deleting === item.id} onClick={() => remove(item)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div> : <div className="empty-table"><div className="empty-receipt"><Search size={22} /></div><strong>{search || category !== "All" ? "No matching expenses" : "Your ledger is waiting"}</strong><span>{search || category !== "All" ? "Try another search or category." : "Start adding expenses to see them here."}</span>{!search && category === "All" && <button className="outline-button" onClick={onAdd}><Plus size={15} /> Add an expense</button>}</div>}
      </section>
    </div>
  );
}
