import { useEffect, useState } from "react";
import { CalendarDays, Check, Copy, MessageCircle, Send, Share2, Sparkles } from "lucide-react";
import { api, money } from "../api";

const periodNames = { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" };

export default function Reports({ notify }) {
  const [period, setPeriod] = useState("month");
  const [date, setDate] = useState(() => { const d = new Date(); if (d.getDate() <= 7) d.setMonth(d.getMonth() - 1, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  async function loadSummary() {
    setLoading(true);
    try {
      const result = await api(`/api/summary?period=${period}&date=${date}`);
      setSummary(result);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadSummary(); }, [period, date]);

  const shareText = summary ? [
    `My ${periodNames[period].toLowerCase()} expense snapshot · ${summary.label}`,
    "",
    `Total recorded: ${money(summary.total)}`,
    `Number of expenses: ${summary.count}`,
    `Average per entry: ${money(summary.average)}`,
    ...(summary.top_categories.length ? ["", "Top categories:", ...summary.top_categories.map((item) => `• ${item.category}: ${money(item.total)}`)] : []),
    "",
    "Tracked with Yearly · Your personal money journal",
  ].join("\n") : "";

  function shareWhatsApp() {
    if (!summary) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener,noreferrer");
  }

  async function copySummary() {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      notify("Summary copied to clipboard");
    } catch {
      notify("Clipboard access was blocked by your browser", "error");
    }
  }

  return (
    <div className="page-content">
      <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR STORY, SUMMED UP</div><h1>Share the <em>big picture.</em></h1><p>Choose a time period, get a neat summary, and send it to someone through WhatsApp.</p></div><div className="report-stamp"><Share2 size={18} /><span>{new Date(`${date}T00:00:00`).getFullYear()}<br /><b>REPORTS</b></span></div></div>
      <div className="reports-grid">
        <section className="panel report-controls">
          <div className="panel-heading"><div><span className="eyebrow">MAKE A SNAPSHOT</span><h2>Choose your view</h2><p>Pick the period and date for your summary.</p></div></div>
          <div className="period-picker">{Object.entries(periodNames).map(([value, label]) => <button key={value} className={period === value ? "period-active" : ""} onClick={() => setPeriod(value)}>{label}</button>)}</div>
          <label className="field-label report-date-label">Reference date<div className="report-date-input"><CalendarDays size={17} /><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div></label>
          <div className="report-tip"><Sparkles size={16} /><span>{period === "year" ? "Your yearly view includes the full selected calendar year." : `Your ${period} view is calculated from the selected date.`}</span></div>
        </section>
        <section className="panel snapshot-panel">
          <div className="snapshot-top"><span className="eyebrow">YOUR EXPENSE SNAPSHOT</span><span className="snapshot-period">{periodNames[period].toUpperCase()}</span></div>
          {loading || !summary ? <div className="loading-state">Putting your snapshot together…</div> : <>
            <div className="snapshot-date">{summary.label}</div>
            <div className="snapshot-total">{money(summary.total)}</div>
            <div className="snapshot-caption">Total recorded expenses</div>
            <div className="snapshot-stats"><div><span>ENTRIES</span><strong>{summary.count}</strong></div><div><span>AVG. PER ENTRY</span><strong>{money(summary.average)}</strong></div></div>
            <div className="snapshot-categories"><strong>Top categories</strong>{summary.top_categories.length ? summary.top_categories.map((item) => <div key={item.category}><span>{item.category}</span><b>{money(item.total)}</b></div>) : <p>No expenses recorded in this period.</p>}</div>
            <div className="snapshot-brand"><span className="snapshot-logo">✳</span> YEARLY <i>·</i> PERSONAL MONEY JOURNAL</div>
          </>}
        </section>
      </div>
      <section className="share-action-panel"><div className="share-action-icon"><MessageCircle size={22} /></div><div className="share-action-copy"><span className="eyebrow">READY WHEN YOU ARE</span><h2>Send this snapshot.</h2><p>WhatsApp opens with your summary ready to send. You choose the person or group.</p></div><div className="share-action-buttons"><button className="whatsapp-button" onClick={shareWhatsApp} disabled={!summary || loading}><MessageCircle size={17} /> Share on WhatsApp <Send size={14} /></button><button className="outline-button copy-button" onClick={copySummary} disabled={!summary || loading}><Copy size={15} /> Copy summary</button></div></section>
      <div className="privacy-reminder"><span><Check size={14} /></span><p><strong>You are in control.</strong> A summary is shared only when you press a share button. Your account and full expense history are never shared automatically.</p></div>
    </div>
  );
}
