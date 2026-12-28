import { useEffect, useState } from "react";
import { Menu, Sparkles, X, Plus, LayoutDashboard, ReceiptText, Target, BarChart3 } from "lucide-react";
import { api } from "./api";
import AuthScreen from "./components/AuthScreen";
import Sidebar from "./components/Sidebar";
import AccountMenu from "./components/AccountMenu";
import ExpenseModal from "./components/ExpenseModal";
import Overview from "./pages/Overview";
import Transactions from "./pages/Transactions";
import Reports from "./pages/Reports";
import PublicShare from "./pages/PublicShare";
import Planning from "./pages/Planning";

const pageTitles = { overview: "Overview", transactions: "Transactions", planning: "Budgets & goals", reports: "Reports & sharing" };

export default function App() {
  const publicShareToken = /^\/share\/([^/]+)\/?$/.exec(window.location.pathname)?.[1] || null;
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activePage, setActivePage] = useState(() => { const saved = localStorage.getItem("yearly-default-page"); return pageTitles[saved] ? saved : "overview"; });
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notice, setNotice] = useState(null);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("yearly-theme") === "dark");
  const [privacyMode, setPrivacyMode] = useState(() => localStorage.getItem("yearly-privacy") === "hidden");
  const [displayName, setDisplayName] = useState("");

  useEffect(() => {
    if (publicShareToken) return undefined;
    let alive = true;
    api("/api/auth/me").then((currentUser) => { if (alive) setUser(currentUser); }).catch(() => { if (alive) setUser(null); }).finally(() => { if (alive) setAuthLoading(false); });
    return () => { alive = false; };
  }, [publicShareToken]);

  useEffect(() => {
    if (!user?.email) { setDisplayName(""); return; }
    const key = `yearly-display-name:${user.email.toLowerCase()}`;
    setDisplayName(localStorage.getItem(key) || "");
  }, [user?.email]);

  useEffect(() => {
    if (!user || publicShareToken) return;
    let alive = true;
    setAnalyticsLoading(true);
    api(`/api/analytics?year=${new Date().getFullYear()}`).then((data) => { if (alive) setAnalytics(data); }).catch((error) => { if (alive) notify(error.message, "error"); }).finally(() => { if (alive) setAnalyticsLoading(false); });
    return () => { alive = false; };
  }, [user, refreshVersion]);

  useEffect(() => {
    localStorage.setItem("yearly-theme", darkMode ? "dark" : "light");
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", darkMode ? "#101914" : "#f5f7f4");
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem("yearly-privacy", privacyMode ? "hidden" : "visible");
  }, [privacyMode]);

  function notify(message, type = "success") {
    setNotice({ message, type });
    window.clearTimeout(window.__yearlyToast);
    window.__yearlyToast = window.setTimeout(() => setNotice(null), 3200);
  }

  function refreshData() {
    setRefreshVersion((value) => value + 1);
  }

  function openAdd() {
    setEditingExpense(null);
    setModalOpen(true);
  }

  function openEdit(expense) {
    setEditingExpense(expense);
    setModalOpen(true);
  }

  async function logout() {
    try { await api("/api/auth/logout", { method: "POST" }); } catch { /* Clear the local view even if the session already expired. */ }
    setUser(null);
    setDisplayName("");
    setAnalytics(null);
    setActivePage("overview");
    notify("You have signed out");
  }

  if (publicShareToken) return <PublicShare token={decodeURIComponent(publicShareToken)} />;
  if (authLoading) return <div className="app-loading"><div className="loading-mark">✳</div><span>Opening your year…</span></div>;
  if (!user) return <AuthScreen onAuth={(newUser) => { setUser(newUser); const saved = localStorage.getItem("yearly-default-page"); setActivePage(pageTitles[saved] ? saved : "overview"); }} />;

  return (
    <div className={`app-shell${privacyMode ? " privacy-mode" : ""}`} data-theme={darkMode ? "dark" : "light"}>
      <Sidebar active={activePage} onNavigate={setActivePage} user={user} displayName={displayName} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={20} /></button><span className="topbar-path">MY SPACE <i>/</i> <strong>{pageTitles[activePage]}</strong></span></div>
          <div className="topbar-right"><button className="primary-button topbar-add" onClick={openAdd}><Plus size={16} /> Add transaction</button><span className="topbar-year"><span /> {new Date().getFullYear()} JOURNAL</span><div className="topbar-divider" /><AccountMenu user={user} displayName={displayName} onDisplayNameChange={(value) => { localStorage.setItem(`yearly-display-name:${user.email.toLowerCase()}`, value); setDisplayName(value); }} privacyMode={privacyMode} onPrivacyToggle={() => setPrivacyMode((value) => !value)} darkMode={darkMode} onDarkModeToggle={() => setDarkMode((value) => !value)} onDefaultPageChange={setActivePage} onLogout={logout} /></div>
        </header>
        {analyticsLoading && !analytics ? <div className="page-content"><div className="loading-dashboard"><div className="loading-mark">✳</div><strong>Gathering your year…</strong><span>Your private expense picture is on its way.</span></div></div> : <>
          {activePage === "overview" && <Overview analytics={analytics || {}} onAdd={openAdd} onNavigate={setActivePage} onEdit={openEdit} />}
          {activePage === "transactions" && <Transactions refreshVersion={refreshVersion} onAdd={openAdd} onEdit={openEdit} notify={notify} />}
          {activePage === "planning" && <Planning notify={notify} />}
          {activePage === "reports" && <Reports notify={notify} />}
        </>}
        <nav className="mobile-bottom-nav" aria-label="Primary navigation">
        <button className={activePage === "overview" ? "mobile-nav-active" : ""} aria-current={activePage === "overview" ? "page" : undefined} onClick={() => setActivePage("overview")}><LayoutDashboard size={19} /><span>Home</span></button>
        <button className={activePage === "transactions" ? "mobile-nav-active" : ""} aria-current={activePage === "transactions" ? "page" : undefined} onClick={() => setActivePage("transactions")}><ReceiptText size={19} /><span>Activity</span></button>
        <button className="mobile-nav-add" onClick={openAdd} aria-label="Add transaction"><span><Plus size={23} /></span><small>Add</small></button>
        <button className={activePage === "planning" ? "mobile-nav-active" : ""} aria-current={activePage === "planning" ? "page" : undefined} onClick={() => setActivePage("planning")}><Target size={19} /><span>Plan</span></button>
        <button className={activePage === "reports" ? "mobile-nav-active" : ""} aria-current={activePage === "reports" ? "page" : undefined} onClick={() => setActivePage("reports")}><BarChart3 size={19} /><span>Reports</span></button>
      </nav>
      <footer className="app-footer"><span>YEARLY <b>✳</b> YOUR MONEY JOURNAL</span><span>MADE FOR THE SMALL THINGS THAT ADD UP.</span><a href="https://wa.me/" target="_blank" rel="noreferrer">Share the love ↗</a></footer>
      </main>
      {modalOpen && <ExpenseModal expense={editingExpense} onClose={() => setModalOpen(false)} onSaved={() => { setModalOpen(false); refreshData(); notify(editingExpense ? "Expense updated" : "Expense added to your journal"); }} />}
      {notice && <div className={`toast ${notice.type === "error" ? "toast-error" : ""}`} role="status"><span>{notice.type === "error" ? <X size={15} /> : <Sparkles size={15} />}</span>{notice.message}</div>}
    </div>
  );
}
