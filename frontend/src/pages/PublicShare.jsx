import { useEffect, useState } from "react";
import { ArrowUpRight, CalendarDays, ChartNoAxesColumnIncreasing, LockKeyhole, ReceiptText, ShieldCheck } from "lucide-react";
import { api, money, shortDate } from "../api";

export default function PublicShare({ token }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow, noarchive";
    document.head.appendChild(robots);
    return () => robots.remove();
  }, []);

  useEffect(() => {
    let alive = true;
    api(`/api/public/shares/${encodeURIComponent(token)}`)
      .then((data) => { if (alive) setReport(data); })
      .catch((err) => { if (alive) setError(err.message || "This shared report is unavailable."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [token]);

  return (
    <main className="public-share-page">
      <header className="public-share-header">
        <a className="public-share-brand" href="/" aria-label="Yearly home"><span>✳</span> YEARLY</a>
        <span className="public-share-label"><LockKeyhole size={13} /> READ-ONLY SHARED REPORT</span>
      </header>
      {loading ? <section className="public-share-state"><div className="loading-mark">✳</div><strong>Opening shared report…</strong></section> : error ? (
        <section className="public-share-state public-share-error">
          <div className="public-share-state-icon"><ReceiptText size={22} /></div>
          <h1>This report is unavailable.</h1>
          <p>{error.includes("unavailable") ? error : "The link may have expired or been revoked by its owner."}</p>
          <a className="public-share-back" href="/">Visit YEARLY <ArrowUpRight size={15} /></a>
        </section>
      ) : report && (
        <div className="public-share-content">
          <div className="public-share-intro">
            <span className="eyebrow"><span className="eyebrow-dot" /> SHARED BY {String(report.owner_name || "A YEARLY USER").toUpperCase()}</span>
            <h1>A spending snapshot<br /><em>worth understanding.</em></h1>
            <p>This is a read-only snapshot of the selected period. No account or sign-in is needed to view it.</p>
          </div>
          <section className="public-share-total-card">
            <div className="public-share-period"><CalendarDays size={15} /> {report.label}</div>
            <div className="public-share-total">{money(report.total)}</div>
            <div className="public-share-total-caption">Total recorded spending</div>
            <div className="public-share-metrics"><div><strong>{report.count}</strong><span>TRANSACTIONS</span></div><div><strong>{money(report.average)}</strong><span>AVERAGE PER ENTRY</span></div></div>
          </section>
          <div className="public-share-grid">
            <section className="panel public-share-panel">
              <div className="panel-heading"><div><span className="eyebrow">SPENDING BREAKDOWN</span><h2>By category</h2></div><ChartNoAxesColumnIncreasing size={18} /></div>
              {report.top_categories?.length ? <div className="public-category-list">{report.top_categories.map((item) => {
                const percent = report.total > 0 ? Math.min(100, (Number(item.total) / Number(report.total)) * 100) : 0;
                return <div className="public-category-row" key={item.category}><div><strong>{item.category}</strong><b>{money(item.total)}</b></div><div className="public-category-track"><span style={{ width: `${percent}%` }} /></div></div>;
              })}</div> : <p className="public-share-muted">No spending was recorded in this period.</p>}
            </section>
            <section className="panel public-share-panel">
              <div className="panel-heading"><div><span className="eyebrow">TRANSACTION HISTORY</span><h2>What was recorded</h2></div><ReceiptText size={18} /></div>
              {report.expenses?.length ? <div className="public-expense-list">{report.expenses.map((item, index) => <div className="public-expense-row" key={`${item.expense_date}-${index}`}><div className="public-expense-dot" /><div className="public-expense-main"><strong>{item.title}</strong><span>{item.category} · {shortDate(item.expense_date)} · {item.payment_method}</span></div><b>{money(item.amount)}</b></div>)}</div> : <p className="public-share-muted">No transactions to show.</p>}
            </section>
          </div>
          <div className="public-share-footer"><span><ShieldCheck size={15} /> Shared as a private link by the owner</span><span>Snapshot created {new Date(report.generated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span></div>
        </div>
      )}
      <footer className="public-share-brand-footer">YEARLY <span>✳</span> YOUR MONEY, YOUR PICTURE</footer>
    </main>
  );
}
