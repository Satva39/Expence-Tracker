import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  UserRound,
  SlidersHorizontal,
  Eye,
  EyeOff,
  Sun,
  Moon,
  LogOut,
  ChevronDown,
  ChevronRight,
  X,
  Mail,
  CalendarDays,
  Home,
  Check,
} from "lucide-react";

const PAGE_OPTIONS = [
  { value: "overview", label: "Overview" },
  { value: "transactions", label: "Transactions" },
  { value: "planning", label: "Budgets & goals" },
  { value: "reports", label: "Reports & sharing" },
];

const DATE_FORMAT_OPTIONS = [
  { value: "dd-mmm-yyyy", label: "28 Dec 2026", preview: "28 Dec 2026" },
  { value: "dd-mm-yyyy", label: "DD/MM/YYYY", preview: "28/12/2026" },
  { value: "mmm-dd-yyyy", label: "Dec 28, 2026", preview: "Dec 28, 2026" },
];

export default function AccountMenu({
  user,
  displayName,
  onDisplayNameChange,
  privacyMode,
  onPrivacyToggle,
  darkMode,
  onDarkModeToggle,
  onDefaultPageChange,
  onLogout,
}) {
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const dialogRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [profileName, setProfileName] = useState(displayName || user?.name || "");
  const [dateFormat, setDateFormat] = useState(() => localStorage.getItem("yearly-date-format") || "dd-mmm-yyyy");
  const [defaultPage, setDefaultPage] = useState(() => localStorage.getItem("yearly-default-page") || "overview");
  const [profileError, setProfileError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!dialog) return undefined;

    // The topbar uses backdrop-filter, which creates a containing block for
    // fixed descendants. The dialog is portalled to <body> below so it uses
    // the real browser viewport, and this effect locks the page behind it.
    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const focusFrame = window.requestAnimationFrame(() => {
      const initialFocus = dialogRef.current?.querySelector("[autofocus]")
        || dialogRef.current?.querySelector("input:not([disabled]), select:not([disabled])")
        || dialogRef.current?.querySelector("button:not([disabled])");
      initialFocus?.focus({ preventScroll: true });
    });

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setDialog(null);
        return;
      }

      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ));
      if (!focusable.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
      triggerRef.current?.focus({ preventScroll: true });
    };
  }, [dialog]);

  const shownName = displayName?.trim() || user?.name || "Your account";
  const initial = shownName.slice(0, 1).toUpperCase();

  function openProfile() {
    setProfileName(shownName);
    setProfileError("");
    setOpen(false);
    setDialog("profile");
  }

  function openPreferences() {
    setDateFormat(localStorage.getItem("yearly-date-format") || "dd-mmm-yyyy");
    setDefaultPage(localStorage.getItem("yearly-default-page") || "overview");
    setOpen(false);
    setDialog("preferences");
  }

  function saveProfile(event) {
    event.preventDefault();
    const nextName = profileName.trim();
    if (nextName.length < 2) {
      setProfileError("Please enter at least 2 characters.");
      return;
    }
    onDisplayNameChange(nextName);
    setDialog(null);
  }

  function savePreferences(event) {
    event.preventDefault();
    localStorage.setItem("yearly-date-format", dateFormat);
    localStorage.setItem("yearly-default-page", defaultPage);
    onDefaultPageChange(defaultPage);
    setDialog(null);
  }

  function signOut() {
    setOpen(false);
    onLogout();
  }

  return (
    <>
      <div className="account-menu-wrap" ref={menuRef}>
        <button
          className={`topbar-user account-trigger${open ? " account-trigger-open" : ""}`}
          type="button"
          aria-haspopup="true"
          aria-expanded={open}
          aria-label={`Account menu for ${shownName}`}
          ref={triggerRef}
          onClick={() => setOpen((value) => !value)}
        >
          <div className="avatar small-avatar account-avatar">{initial}</div>
          <span className="account-trigger-name">{shownName.split(" ")[0]}</span>
          <ChevronDown className="account-trigger-chevron" size={15} />
        </button>

        {open && (
          <div className="account-menu-popover" role="group" aria-label="Account menu">
            <div className="account-menu-heading">
              <span className="avatar account-menu-avatar">{initial}</span>
              <div className="account-menu-heading-copy">
                <strong>{shownName}</strong>
                <span>{user?.email || "Signed-in account"}</span>
              </div>
              <span className="account-status-dot" title="Signed in" />
            </div>

            <div className="account-menu-section-label">YOUR ACCOUNT</div>
            <button className="account-menu-item" type="button" onClick={openProfile}>
              <span className="account-menu-icon"><UserRound size={17} /></span>
              <span className="account-menu-item-copy"><strong>My profile</strong><small>Account details and display name</small></span>
              <ChevronRight size={15} />
            </button>
            <button className="account-menu-item" type="button" onClick={openPreferences}>
              <span className="account-menu-icon"><SlidersHorizontal size={17} /></span>
              <span className="account-menu-item-copy"><strong>Preferences</strong><small>Date format and opening page</small></span>
              <ChevronRight size={15} />
            </button>

            <div className="account-menu-divider" />
            <div className="account-menu-section-label">QUICK SETTINGS</div>
            <div className="account-menu-toggle-row">
              <span className="account-menu-icon">{privacyMode ? <EyeOff size={17} /> : <Eye size={17} />}</span>
              <span className="account-menu-item-copy"><strong>Privacy mode</strong><small>{privacyMode ? "Amounts are hidden" : "Show financial amounts"}</small></span>
              <button className={`account-switch${privacyMode ? " is-on" : ""}`} type="button" role="switch" aria-checked={privacyMode} aria-label="Toggle privacy mode" onClick={onPrivacyToggle}><span /></button>
            </div>
            <div className="account-menu-toggle-row">
              <span className="account-menu-icon">{darkMode ? <Moon size={17} /> : <Sun size={17} />}</span>
              <span className="account-menu-item-copy"><strong>Appearance</strong><small>{darkMode ? "Dark theme" : "Light theme"}</small></span>
              <button className={`account-switch${darkMode ? " is-on" : ""}`} type="button" role="switch" aria-checked={darkMode} aria-label="Toggle dark appearance" onClick={onDarkModeToggle}><span /></button>
            </div>

            <div className="account-menu-divider" />
            <button className="account-menu-signout" type="button" onClick={signOut}>
              <LogOut size={17} />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </div>

      {dialog && createPortal(
        <>
          {dialog === "profile" && (
            <div className="account-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
              <section ref={dialogRef} className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title" tabIndex={-1}>
                <div className="account-dialog-heading">
                  <div><span className="eyebrow">YOUR ACCOUNT</span><h2 id="profile-dialog-title">My profile</h2><p>Personalize the name shown in your YEARLY workspace.</p></div>
                  <button className="account-dialog-close" type="button" onClick={() => setDialog(null)} aria-label="Close profile"><X size={18} /></button>
                </div>
                <form onSubmit={saveProfile} className="account-dialog-form">
                  <label className="account-dialog-label">Display name
                    <input value={profileName} onChange={(event) => { setProfileName(event.target.value); setProfileError(""); }} maxLength={80} autoFocus />
                  </label>
                  <label className="account-dialog-label">Registered email
                    <span className="account-readonly-field"><Mail size={16} />{user?.email || "No email available"}</span>
                  </label>
                  <div className="account-info-note">Your display name is saved on this device only. Your registered account name and email are not changed.</div>
                  {profileError && <p className="account-dialog-error" role="alert">{profileError}</p>}
                  <div className="account-dialog-actions"><button className="outline-button" type="button" onClick={() => setDialog(null)}>Cancel</button><button className="primary-button" type="submit"><Check size={16} /> Save display name</button></div>
                </form>
              </section>
            </div>
          )}

          {dialog === "preferences" && (
            <div className="account-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
              <section ref={dialogRef} className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="preferences-dialog-title" tabIndex={-1}>
                <div className="account-dialog-heading">
                  <div><span className="eyebrow">MAKE IT YOURS</span><h2 id="preferences-dialog-title">Preferences</h2><p>Choose how YEARLY is presented on this device.</p></div>
                  <button className="account-dialog-close" type="button" onClick={() => setDialog(null)} aria-label="Close preferences"><X size={18} /></button>
                </div>
                <form onSubmit={savePreferences} className="account-dialog-form">
                  <label className="account-dialog-label">Currency
                    <span className="account-readonly-field currency-readonly">₹ <strong>INR · Indian Rupee</strong><span className="fixed-preference-tag">FIXED</span></span>
                  </label>
                  <p className="account-field-hint">YEARLY currently records amounts in INR. Currency conversion is not enabled, so this setting is fixed to avoid displaying incorrect values.</p>
                  <label className="account-dialog-label">Date format
                    <span className="account-select-wrap"><CalendarDays size={16} /><select value={dateFormat} onChange={(event) => setDateFormat(event.target.value)}>{DATE_FORMAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></span>
                  </label>
                  <label className="account-dialog-label">Default opening page
                    <span className="account-select-wrap"><Home size={16} /><select value={defaultPage} onChange={(event) => setDefaultPage(event.target.value)}>{PAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></span>
                  </label>
                  <div className="account-preference-preview"><span>DATE PREVIEW</span><strong>{DATE_FORMAT_OPTIONS.find((option) => option.value === dateFormat)?.preview || "28 Dec 2026"}</strong></div>
                  <div className="account-dialog-actions"><button className="outline-button" type="button" onClick={() => setDialog(null)}>Cancel</button><button className="primary-button" type="submit"><Check size={16} /> Save preferences</button></div>
                </form>
              </section>
            </div>
          )}
        </>,
        document.body
      )}
    </>
  );
}
