import { useEffect, useMemo, useState } from "react";
import { Download, FileUp, FileText, FileSpreadsheet, Pencil, Plus, Search, Trash2, SlidersHorizontal } from "lucide-react";
import { api, downloadFile, money, shortDate, paymentLabel } from "../api";

const baseCategories = ["Food", "Transport", "Shopping", "Bills", "Education", "Health", "Entertainment", "Travel", "Other", "Salary", "Business", "Gift", "Investment", "Other income"];

export default function Transactions({ refreshVersion, onAdd, onEdit, notify }) {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState(["All", ...baseCategories]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [paymentMethod, setPaymentMethod] = useState("All");
  const [transactionType, setTransactionType] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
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
      if (paymentMethod !== "All") params.set("payment_method", paymentMethod);
      if (transactionType !== "All") params.set("transaction_type", transactionType);
      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);
      setItems(await api(`/api/expenses?${params.toString()}`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    api("/api/categories").then((rows) => {
      if (active) setCategories(["All", ...new Set(rows.map((row) => row.name))]);
    }).catch(() => { if (active) setCategories(["All", ...baseCategories]); });
    return () => { active = false; };
  }, []);

  useEffect(() => { const timer = setTimeout(load, 180); return () => clearTimeout(timer); }, [refreshVersion, search, category, paymentMethod, transactionType, startDate, endDate]);

  const total = useMemo(() => items.filter((item) => item.transaction_type !== "income").reduce((sum, item) => sum + Number(item.amount), 0), [items]);
  const incomeTotal = useMemo(() => items.filter((item) => item.transaction_type === "income").reduce((sum, item) => sum + Number(item.amount), 0), [items]);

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
    const header = ["Type", "Title", "Amount (INR)", "Category", "Date", "Payment breakdown", "Note"];
    const safeCell = (value) => {
      const text = String(value ?? "");
      return /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
    };
    const rows = items.map((item) => [item.transaction_type || "expense", item.title, item.amount, item.category, item.expense_date, paymentLabel(item), item.note || ""]);
    const csv = [header, ...rows].map((row) => row.map((value) => `"${safeCell(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "yearly-expenses.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (category !== "All") params.set("category", category);
      if (paymentMethod !== "All") params.set("payment_method", paymentMethod);
      if (transactionType !== "All") params.set("transaction_type", transactionType);
      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);
      await downloadFile(`/api/expenses/export.xlsx?${params.toString()}`, "yearly-expenses.xlsx");
      notify("Excel workbook exported");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setExporting(false);
    }
  }

  function parseCsvLine(line) {
    const result = [];
    let value = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"' && line[index + 1] === '"' && quoted) { value += '"'; index += 1; }
      else if (char === '"') quoted = !quoted;
      else if (char === "," && !quoted) { result.push(value.trim()); value = ""; }
      else value += char;
    }
    result.push(value.trim());
    return result;
  }

  function parseStatementDate(raw) {
    const value = String(raw || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
    if (match) return `${match[3]}-${String(match[2]).padStart(2, "0")}-${String(match[1]).padStart(2, "0")}`;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
  }

  async function importStatement(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) { notify("Choose a CSV bank statement file", "error"); return; }
    setImporting(true);
    try {
      const text = await file.text();
      const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
      if (lines.length < 2) throw new Error("The CSV file does not contain transaction rows.");
      const headers = parseCsvLine(lines[0]).map((header) => header.toLowerCase().replace(/[^a-z0-9]/g, ""));
      const findColumn = (...names) => headers.findIndex((header) => names.includes(header));
      const dateCol = findColumn("date", "transactiondate", "valuedate", "posteddate");
      const titleCol = findColumn("description", "narration", "merchant", "details", "particulars", "title");
      const amountCol = findColumn("amount", "transactionamount", "netamount");
      const debitCol = findColumn("debit", "withdrawal", "withdrawalamount", "debitamount");
      const creditCol = findColumn("credit", "deposit", "depositamount", "creditamount");
      const typeCol = findColumn("type", "transactiontype", "drcr", "creditdebit");
      const categoryCol = findColumn("category");
      const methodCol = findColumn("paymentmethod", "mode", "channel");
      if (dateCol < 0 || titleCol < 0 || (amountCol < 0 && debitCol < 0 && creditCol < 0)) throw new Error("CSV needs Date, Description/Narration, and Amount or Debit/Credit columns.");
      let imported = 0;
      let skipped = 0;
      for (const line of lines.slice(1)) {
        const columns = parseCsvLine(line);
        const date = parseStatementDate(columns[dateCol]);
        const title = (columns[titleCol] || "Imported transaction").slice(0, 120).trim();
        const parseAmount = (value) => {
          const cleaned = String(value || "").replace(/[₹,$\s]/g, "").replace(/,/g, "");
          const number = Number(cleaned);
          return Number.isFinite(number) ? number : 0;
        };
        let transactionType = "expense";
        let amount = 0;
        if (amountCol >= 0) {
          const signedAmount = parseAmount(columns[amountCol]);
          amount = Math.abs(signedAmount);
          if (signedAmount < 0) transactionType = "expense";
          const statementType = typeCol >= 0 ? String(columns[typeCol] || "").toLowerCase() : "";
          if (/^(cr|credit|deposit|income)$/.test(statementType)) transactionType = "income";
          else if (/^(dr|debit|withdrawal|expense)$/.test(statementType)) transactionType = "expense";
        } else {
          const debitAmount = debitCol >= 0 ? Math.abs(parseAmount(columns[debitCol])) : 0;
          const creditAmount = creditCol >= 0 ? Math.abs(parseAmount(columns[creditCol])) : 0;
          if (debitAmount > 0) { amount = debitAmount; transactionType = "expense"; }
          else if (creditAmount > 0) { amount = creditAmount; transactionType = "income"; }
        }
        if (!date || date < "2026-12-01" || !title || !Number.isFinite(amount) || amount <= 0) { skipped += 1; continue; }
        const suppliedCategory = categoryCol >= 0 ? columns[categoryCol] : "";
        const incomeCategories = ["Salary", "Business", "Gift", "Investment", "Other income"];
        const expenseCategories = ["Food", "Transport", "Shopping", "Bills", "Education", "Health", "Entertainment", "Travel", "Other"];
        const allowedCategories = transactionType === "income" ? incomeCategories : expenseCategories;
        const category = allowedCategories.includes(suppliedCategory) ? suppliedCategory : (transactionType === "income" ? "Other income" : "Other");
        const rawMethod = methodCol >= 0 ? (columns[methodCol] || "") : "";
        const payment = ["UPI", "Cash", "Card", "Bank transfer", "Other"].find((method) => method.toLowerCase() === rawMethod.toLowerCase()) || "Other";
        try {
          await api("/api/expenses", { method: "POST", body: JSON.stringify({ transaction_type: transactionType, title, amount, category, expense_date: date, payment_method: payment, payment_splits: [{ method: payment, amount }], note: "Imported from CSV statement" }) });
          imported += 1;
        } catch { skipped += 1; }
      }
      await load();
      notify(`Imported ${imported} transactions; skipped ${skipped}.`);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="page-content">
      <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR PERSONAL LEDGER</div><h1>Every entry, <em>in its place.</em></h1><p>A complete record of the things you spend on across every year.</p></div><button className="primary-button add-expense-btn" onClick={onAdd}><Plus size={18} /> Add expense</button></div>
      <div className="ledger-summary"><div><span>VISIBLE ENTRIES</span><strong>{items.length}</strong></div><div><span>VISIBLE EXPENSES</span><strong className="sensitive-value">{money(total)}</strong></div><div><span>VISIBLE INCOME</span><strong className="sensitive-value">{money(incomeTotal)}</strong></div><div className="ledger-summary-note"><SlidersHorizontal size={16} /> Your filters update this ledger instantly.</div></div>
      <section className="panel transactions-panel">
        <div className="filter-row"><div className="search-input"><Search size={17} /><input placeholder="Search expenses…" value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="filter-controls"><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">{categories.map((item) => <option key={item}>{item}</option>)}</select><select value={transactionType} onChange={(event) => setTransactionType(event.target.value)} aria-label="Filter by type"><option value="All">All types</option><option value="expense">Expenses</option><option value="income">Income</option></select><select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} aria-label="Filter by payment method">{["All", "UPI", "Cash", "Card", "Bank transfer", "Other", "Multiple"].map((item) => <option key={item}>{item}</option>)}</select><label className="filter-date"><span>From</span><input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} min="2026-12-01" /></label><label className="filter-date"><span>To</span><input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} min="2026-12-01" /></label><button className="outline-button export-button" onClick={exportCsv} disabled={!items.length}><Download size={15} /> CSV</button><button className="outline-button export-button" onClick={exportExcel} disabled={!items.length || exporting}><FileSpreadsheet size={15} /> {exporting ? "Exporting…" : "Excel"}</button><button className="outline-button export-button" onClick={() => window.print()} disabled={!items.length}><FileText size={15} /> PDF / Print</button><label className="outline-button export-button import-button"><FileUp size={15} /> {importing ? "Importing…" : "Import CSV"}<input type="file" accept=".csv,text/csv" onChange={importStatement} disabled={importing} hidden /></label></div></div>
        {error && <div className="inline-error">{error}</div>}
        {loading ? <div className="loading-state">Gathering your entries…</div> : items.length ? <>
          <div className="table-wrap"><table className="expense-table full-table"><thead><tr><th>DESCRIPTION</th><th>TYPE</th><th>CATEGORY</th><th>DATE</th><th>PAYMENT</th><th className="amount-cell">AMOUNT</th><th className="action-cell">ACTIONS</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><strong>{item.title}</strong>{item.note && <small className="row-note">{item.note}</small>}</td><td><span className={`transaction-kind ${item.transaction_type === "income" ? "income-kind" : ""}`}>{item.transaction_type === "income" ? "Income" : "Expense"}</span></td><td><span className={`category-chip ${item.transaction_type === "income" ? "income-chip" : ""}`}>{item.category}</span></td><td>{shortDate(item.expense_date)}</td><td className="payment-cell">{paymentLabel(item)}</td><td className="amount-cell amount-text">{item.transaction_type === "income" ? "+" : "−"}{money(item.amount)}</td><td className="action-cell"><button className="row-action" title="Edit" aria-label={`Edit ${item.title}`} onClick={() => onEdit(item)}><Pencil size={15} /></button><button className="row-action danger-action" title="Delete" aria-label={`Delete ${item.title}`} disabled={deleting === item.id} onClick={() => remove(item)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>
          <div className="mobile-transaction-list">{items.map((item) => <article className="mobile-ledger-card" key={`mobile-${item.id}`}><div className="mobile-ledger-main"><span className={`mobile-transaction-icon ${item.transaction_type === "income" ? "mobile-income-icon" : ""}`}>{item.transaction_type === "income" ? "↗" : "−"}</span><div className="mobile-transaction-copy"><strong>{item.title}</strong><small>{item.category} · {shortDate(item.expense_date)}</small><small>{paymentLabel(item)}</small></div><b className={item.transaction_type === "income" ? "mobile-income-amount" : ""}>{item.transaction_type === "income" ? "+" : "−"}{money(item.amount)}</b></div><div className="mobile-ledger-actions"><span className={`transaction-kind ${item.transaction_type === "income" ? "income-kind" : ""}`}>{item.transaction_type === "income" ? "Income" : "Expense"}</span><div><button className="row-action" title="Edit" aria-label={`Edit ${item.title}`} onClick={() => onEdit(item)}><Pencil size={15} /></button><button className="row-action danger-action" title="Delete" aria-label={`Delete ${item.title}`} disabled={deleting === item.id} onClick={() => remove(item)}><Trash2 size={15} /></button></div></div></article>)}</div>
        </> : <div className="empty-table"><div className="empty-receipt"><Search size={22} /></div><strong>{search || category !== "All" ? "No matching expenses" : "Your ledger is waiting"}</strong><span>{search || category !== "All" ? "Try another search or category." : "Start adding expenses to see them here."}</span>{!search && category === "All" && <button className="outline-button" onClick={onAdd}><Plus size={15} /> Add an expense</button>}</div>}
      </section>
    </div>
  );
}
