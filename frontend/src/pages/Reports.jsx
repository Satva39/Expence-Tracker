import { useEffect, useState } from "react";
import { CalendarDays, Check, Copy, Link2, MessageCircle, Send, Share2, Sparkles, ShieldCheck, X } from "lucide-react";
import { api, money } from "../api";

const periodNames = { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" };

export default function Reports({ notify }) {
  const [period, setPeriod] = useState("month");
  const [date, setDate] = useState(() => { const d = new Date(); if (d.getDate() <= 7) d.setMonth(d.getMonth() - 1, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sharedLink, setSharedLink] = useState(null);
  const [savedShares, setSavedShares] = useState([]);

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

  async function loadSavedShares() {
    try { setSavedShares(await api("/api/shares")); }
    catch (err) { notify(err.message, "error"); }
  }

  useEffect(() => { setSharedLink(null); loadSummary(); }, [period, date]);
  useEffect(() => { loadSavedShares(); }, []);

  async function createShareLink() {
    setCreating(true);
    try {
      const result = await api(`/api/shares?period=${period}&date=${date}`, { method: "POST" });
      const url = `${window.location.origin}/share/${result.token}`;
      setSharedLink({ id: result.id, url, label: result.label });
      await loadSavedShares();
      notify("A read-only sharing link is ready");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setCreating(false);
    }
  }

  async function copyLink() {
    if (!sharedLink?.url) return;
    try {
      await navigator.clipboard.writeText(sharedLink.url);
      notify("Report link copied");
    } catch {
      notify("Clipboard access was blocked by your browser", "error");
    }
  }

  function shareWhatsApp() {
    if (!sharedLink?.url) return;
    const message = `View my ${periodNames[period].toLowerCase()} expense report for ${sharedLink.label} on YEARLY: ${sharedLink.url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  async function revokeLink() {
    if (!sharedLink?.id) return;
    try {
      await api(`/api/shares/${sharedLink.id}`, { method: "DELETE" });
      setSharedLink(null);
      await loadSavedShares();
      notify("The shared link has been revoked");
    } catch (err) {
      notify(err.message, "error");
    }
  }

  async function revokeSavedShare(id) {
    try {
      await api(`/api/shares/${id}`, { method: "DELETE" });
      if (sharedLink?.id === id) setSharedLink(null);
      await loadSavedShares();
      notify("The shared link has been revoked");
    } catch (err) {
      notify(err.message, "error");
    }
  }

  return (
    <div className="page-content">
      <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR STORY, SUMMED UP</div><h1>Share the <em>big picture.</em></h1><p>Create a website link. The person receiving it can view this report without signing in.</p></div><div className="report-stamp"><Share2 size={18} /><span>{new Date(`${date}T00:00:00`).getFullYear()}<br /><b>REPORTS</b></span></div></div>
      <div className="reports-grid">
        <section className="panel report-controls">
          <div className="panel-heading"><div><span className="eyebrow">MAKE A SNAPSHOT</span><h2>Choose your view</h2><p>Pick the period and date for your report link.</p></div></div>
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
      <section className="share-action-panel">
        <div className="share-action-icon"><Link2 size={22} /></div>
        <div className="share-action-copy"><span className="eyebrow">A WEBSITE LINK, NOT A TEXT SUMMARY</span><h2>Create a view-only report link.</h2><p>The receiver opens a YEARLY page and sees the spending totals, category breakdown and transaction list. No login or registration required.</p></div>
        <div className="share-action-buttons"><button className="primary-button" onClick={createShareLink} disabled={!summary || loading || creating}><Link2 size={16} /> {creating ? "Creating…" : "Create report link"}</button></div>
      </section>
      {sharedLink && <section className="created-share-panel">
        <div className="created-share-heading"><div><span className="eyebrow">YOUR LINK IS READY</span><strong>{sharedLink.label}</strong></div><button className="row-action danger-action" onClick={revokeLink} title="Revoke this link" aria-label="Revoke this link"><X size={16} /></button></div>
        <div className="share-url-field"><Link2 size={16} /><input value={sharedLink.url} readOnly aria-label="Shared report URL" /><button className="outline-button" onClick={copyLink}><Copy size={15} /> Copy link</button></div>
        <div className="created-share-actions"><button className="whatsapp-button" onClick={shareWhatsApp}><MessageCircle size={17} /> Share link on WhatsApp <Send size={14} /></button><span><ShieldCheck size={14} /> Anyone with this link can view this snapshot.</span></div>
      </section>}
      <section className="panel saved-shares-panel">
        <div className="panel-heading"><div><span className="eyebrow">SHARE ACCESS</span><h2>Previously created links</h2><p>The original URL is only shown when created. You can revoke any link here.</p></div><ShieldCheck size={18} /></div>
        {savedShares.length ? <div className="saved-shares-list">{savedShares.map((item) => <div className="saved-share-row" key={item.id}><div><strong>{item.label}</strong><small>{periodNames[item.period] || item.period} · Created {new Date(item.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small></div><span className={`saved-share-status ${item.revoked ? "is-revoked" : "is-active"}`}>{item.revoked ? "Revoked" : "Active"}</span>{!item.revoked && <button className="row-action danger-action" onClick={() => revokeSavedShare(item.id)} title="Revoke this link" aria-label={`Revoke ${item.label} link`}><X size={15} /></button>}</div>)}</div> : <p className="saved-shares-empty">No shared reports have been created yet.</p>}
      </section>
      <div className="privacy-reminder"><span><Check size={14} /></span><p><strong>You control access.</strong> Shared reports are read-only snapshots. The link does not expose your account, email address or private notes, and you can revoke it at any time.</p></div>
    </div>
  );
}
