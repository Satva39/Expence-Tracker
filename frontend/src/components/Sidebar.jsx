import { BarChart3, LayoutDashboard, ReceiptText, Share2, LogOut, X, Target } from "lucide-react";
import Brand from "./Brand";

const navItems = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", icon: ReceiptText },
  { id: "planning", label: "Budgets & goals", icon: Target },
  { id: "reports", label: "Reports & sharing", icon: BarChart3 },
];

export default function Sidebar({ active, onNavigate, user, onLogout, open, onClose }) {
  return (
    <>
      {open && <button className="sidebar-scrim" onClick={onClose} aria-label="Close navigation" />}
      <aside className={`sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand"><Brand /><button className="mobile-close" onClick={onClose}><X size={18} /></button></div>
        <div className="sidebar-year"><span className="year-spark">✳</span><div><strong>YOUR JOURNAL</strong><small>Every day, every year</small></div><span className="year-tag">LIVE</span></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="main-nav">
          {navItems.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${active === id ? "nav-active" : ""}`} onClick={() => { onNavigate(id); onClose(); }}><Icon size={18} strokeWidth={1.9} /><span>{label}</span>{active === id && <i />}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="share-nudge"><div className="share-nudge-icon"><Share2 size={17} /></div><strong>Good things are<br />better shared.</strong><span>Send a spending snapshot to someone you trust.</span><button onClick={() => { onNavigate("reports"); onClose(); }}>Explore sharing <span>↗</span></button></div>
          <div className="profile-row"><div className="avatar">{(user?.name || "U").slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{user?.name || "Your account"}</strong><span>{user?.email || ""}</span></div><button className="logout-button" onClick={onLogout} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button></div>
        </div>
      </aside>
    </>
  );
}
