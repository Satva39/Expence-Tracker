import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, CalendarDays, Plus, Receipt, Sparkles, Wallet } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, money, shortDate, paymentLabel } from "../api";

const categoryColors = {
  Food: "#d99d61", Transport: "#729b8b", Shopping: "#9484c8", Bills: "#d57e82", Education: "#6d97c7",
  Health: "#8eaa76", Entertainment: "#c78fb0", Travel: "#75aeb0", Other: "#a4a9a8",
};
const categoryEmoji = { Food: "🍲", Transport: "🛺", Shopping: "🛍️", Bills: "🧾", Education: "📚", Health: "🌿", Entertainment: "🎬", Travel: "✈️", Other: "✦" };

function StatCard({ label, value, detail, icon: Icon, className = "" }) {
  return <div className={`stat-card ${className}`}><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={18} /></span></div><strong className="sensitive-value">{value}</strong><small>{detail}</small></div>;
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return <div className="chart-tooltip"><span>{label}</span><strong>{money(payload[0].value)}</strong></div>;
}

export default function Overview({ analytics, onAdd, onNavigate, onEdit }) {
  const [recap, setRecap] = useState(null);
  const [categoryMeta, setCategoryMeta] = useState({});
  const currentYear = new Date().getFullYear();
  useEffect(() => { let active = true; api(`/api/monthly-recap?today=${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,"0")}-${String(new Date().getDate()).padStart(2,"0")}`).then((data) => { if (active) setRecap(data?.available ? data : null); }).catch(() => { if (active) setRecap(null); }); return () => { active = false; }; }, []);
  useEffect(() => { let active = true; api("/api/categories").then((rows) => { if (active) setCategoryMeta(Object.fromEntries(rows.map((row) => [row.name, row]))); }).catch(() => {}); return () => { active = false; }; }, []);
  const monthData = analytics?.monthly || [];
  const categories = analytics?.categories || [];
  const total = analytics?.total || 0;
  const recent = analytics?.recent || [];
  const topCategory = categories[0];
  const activeMonthCount = useMemo(() => monthData.filter((item) => item.total > 0).length, [monthData]);

  return (
    <div className="page-content">
      <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR YEAR AT A GLANCE</div><h1>A clearer view of <em>your year.</em></h1><p>Every small entry builds a better picture. Here's how {currentYear} is shaping up.</p></div><button className="primary-button add-expense-btn" onClick={onAdd}><Plus size={18} /> Add expense</button></div>

      {recap && <section className="monthly-recap-card">
        <div className="recap-art"><span className="recap-orbit orbit-one"/><span className="recap-orbit orbit-two"/><span className="recap-spark">✳</span><small>MONTH<br/>CLOSED</small></div>
        <div className="recap-copy"><div className="eyebrow"><span className="eyebrow-dot"/> YOUR MONTHLY RECAP · AVAILABLE FOR 7 DAYS</div><h2>{recap.label} in review.</h2><p>{recap.count ? `You recorded ${recap.count} expenses totalling ${money(recap.total)}.` : "A fresh month, with no expenses recorded yet."} {recap.top_category ? `Your biggest category was ${recap.top_category.category}.` : "Your spending story starts with the next entry."}</p><div className="recap-facts">{recap.top_category && <span><b>{money(recap.top_category.total)}</b><small>TOP CATEGORY · {recap.top_category.category.toUpperCase()}</small></span>}{recap.biggest_day && <span><b>{money(recap.biggest_day.total)}</b><small>BIGGEST DAY · {shortDate(recap.biggest_day.date)}</small></span>}{recap.biggest_expense && <span><b>{money(recap.biggest_expense.amount)}</b><small>LARGEST SINGLE EXPENSE</small></span>}</div></div>
        <div className="recap-side"><span className={recap.change_amount > 0 ? "recap-up" : "recap-down"}>{recap.change_percent === null ? "NEW" : `${recap.change_amount > 0 ? "+" : ""}${recap.change_percent}%`}</span><small>{recap.change_percent === null ? "NO PRIOR MONTH" : "VS PREVIOUS MONTH"}</small><button onClick={() => onNavigate("reports")}>Explore recap <ArrowUpRight size={14}/></button><small className="recap-expiry">Available through {shortDate(recap.available_until)}</small></div>
      </section>}

      <section className="stats-grid">
        <StatCard label="Total expenses" value={money(total)} detail={`Across your ${currentYear} ledger`} icon={Wallet} className="stat-primary" />
        <StatCard label="Total income" value={money(analytics?.income_total || 0)} detail={`${analytics?.income_count || 0} income entries`} icon={Receipt} />
        <StatCard label="Net cash flow" value={money(analytics?.net_cash_flow || 0)} detail="Income minus expenses" icon={CalendarDays} />
        <StatCard label="Transactions" value={analytics?.count || 0} detail="Income and expense entries" icon={Sparkles} />
      </section>

      <section className="dashboard-grid">
        <div className="panel spending-panel">
          <div className="panel-heading"><div><span className="eyebrow">THE BIG PICTURE</span><h2>Monthly spending</h2><p>Your spending, month by month in {currentYear}.</p></div><span className="panel-year">JAN — DEC · {currentYear}</span></div>
          <div className="chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthData} margin={{ top: 12, right: 12, bottom: 0, left: -18 }}>
                <defs><linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#729b8b" stopOpacity={0.28} /><stop offset="100%" stopColor="#729b8b" stopOpacity={0.015} /></linearGradient></defs>
                <CartesianGrid stroke="#e9eeea" strokeDasharray="4 5" vertical={false} />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: "#9aa39d", fontSize: 11 }} dy={9} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#9aa39d", fontSize: 10 }} tickFormatter={(value) => value >= 1000 ? `${Math.round(value / 1000)}k` : value} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#cad8d0", strokeDasharray: "4 4" }} />
                <Area type="monotone" dataKey="total" stroke="#65917f" strokeWidth={2.7} fill="url(#spendFill)" activeDot={{ r: 5, fill: "#65917f", stroke: "#fff", strokeWidth: 3 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-foot"><span><i className="legend-dot" /> Total expenses</span><span>{activeMonthCount} of 12 months with entries</span></div>
        </div>

        <div className="panel category-panel">
          <div className="panel-heading"><div><span className="eyebrow">WHERE IT GOES</span><h2>By category</h2><p>Your biggest spending themes.</p></div></div>
          {categories.length ? <div className="category-list">{categories.slice(0, 5).map((item) => <div className="category-item" key={item.category}><div className="category-line"><span className="category-emoji" style={{ color: categoryMeta[item.category]?.color || undefined }}>{categoryMeta[item.category]?.icon || categoryEmoji[item.category] || "✦"}</span><div className="category-name"><strong>{item.category}</strong><small>{total ? `${Math.round(item.total / total * 100)}% of total` : "—"}</small></div><b>{money(item.total)}</b></div><div className="category-track"><i style={{ width: `${total ? item.total / total * 100 : 0}%`, background: categoryMeta[item.category]?.color || categoryColors[item.category] || "#aaa" }} /></div></div>)}</div> : <div className="empty-category"><div className="empty-orbit">✳</div><strong>Your categories will bloom here.</strong><span>Add your first expense to start seeing the picture.</span><button onClick={onAdd}>Add the first one <ArrowUpRight size={14} /></button></div>}
          {topCategory && <div className="category-insight"><span>✦</span><p><strong>{topCategory.category}</strong> is your most recorded category so far.</p></div>}
        </div>
      </section>

      <section className="panel recent-panel">
        <div className="panel-heading recent-heading"><div><span className="eyebrow">FRESH FROM YOUR LEDGER</span><h2>Recent transactions</h2><p>The latest additions to your journal.</p></div><button className="text-button" onClick={() => onNavigate("transactions")}>See all transactions <ArrowUpRight size={15} /></button></div>
        {recent.length ? <>
          <div className="table-wrap"><table className="expense-table"><thead><tr><th>DESCRIPTION</th><th>CATEGORY</th><th>DATE</th><th>PAYMENT</th><th className="amount-cell">AMOUNT</th></tr></thead><tbody>{recent.map((item) => <tr key={item.id} onClick={() => onEdit(item)}><td><span className="expense-title-dot" style={{ background: categoryMeta[item.category]?.color || categoryColors[item.category] || "#aaa" }} /><strong>{item.title}</strong><small className="transaction-kind">{item.transaction_type === "income" ? "INCOME" : "EXPENSE"}</small></td><td><span className={`category-chip ${item.transaction_type === "income" ? "income-chip" : ""}`}>{item.category}</span></td><td>{shortDate(item.expense_date)}</td><td className="payment-cell">{paymentLabel(item)}</td><td className="amount-cell amount-text">{money(item.amount)}</td></tr>)}</tbody></table></div>
          <div className="mobile-transaction-list">{recent.map((item) => <button className="mobile-transaction-card" key={`mobile-${item.id}`} onClick={() => onEdit(item)}><span className="mobile-transaction-icon" style={{ background: `${categoryMeta[item.category]?.color || categoryColors[item.category] || "#8ca595"}20`, color: categoryMeta[item.category]?.color || categoryColors[item.category] || "#638d7b" }}>{categoryMeta[item.category]?.icon || categoryEmoji[item.category] || "✦"}</span><span className="mobile-transaction-copy"><strong>{item.title}</strong><small>{item.category} · {shortDate(item.expense_date)}</small></span><b className={item.transaction_type === "income" ? "mobile-income-amount" : ""}>{item.transaction_type === "income" ? "+" : "−"}{money(item.amount)}</b></button>)}</div>
        </> : <div className="empty-table"><div className="empty-receipt"><Receipt size={22} /></div><strong>No expenses just yet</strong><span>Your first entry is only a few taps away.</span><button className="outline-button" onClick={onAdd}><Plus size={15} /> Add your first expense</button></div>}
      </section>

      <div className="bottom-note"><span><Sparkles size={14} /> A little note</span><p>Small, consistent entries make the clearest year-end picture. You’ve got this.</p></div>
    </div>
  );
}
