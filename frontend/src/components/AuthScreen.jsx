import { useState } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Sparkles, Wallet } from "lucide-react";
import { api } from "../api";
import Brand from "./Brand";

export default function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload = mode === "login"
        ? { email: form.email, password: form.password }
        : { name: form.name, email: form.email, password: form.password };
      const user = await api(endpoint, { method: "POST", body: JSON.stringify(payload) });
      onAuth(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-art-panel">
        <div className="art-orb orb-one" /><div className="art-orb orb-two" />
        <div className="auth-art-content">
          <Brand />
          <div className="art-copy">
            <span className="eyebrow light"><Sparkles size={13} /> YOUR YEAR, IN FOCUS</span>
            <h1>Make every<br />rupee <em>count.</em></h1>
            <p>A calmer way to understand your spending. One day, one month, one clear picture at a time.</p>
          </div>
          <div className="mini-preview">
            <div className="preview-top"><span>Live overview</span><span className="preview-pill">YOUR SPACE</span></div>
            <div className="preview-value">₹ 24,850<span> tracked so far</span></div>
            <div className="preview-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
            <div className="preview-foot"><span>JAN</span><span>DEC</span><span><span className="dot" /> Every entry, in one place</span></div>
          </div>
          <div className="art-footer"><span>PRIVATE BY DESIGN</span><span>01 / 27</span></div>
        </div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-mobile-brand"><Brand /></div>
        <div className="auth-form-wrap">
          <div className="form-heading">
            <span className="eyebrow">WELCOME TO YOUR MONEY JOURNAL</span>
            <h2>{mode === "login" ? "Good to see you." : "Create your space."}</h2>
            <p>{mode === "login" ? "Sign in to pick up where you left off." : "A fresh start for a more mindful year."}</p>
          </div>
          <div className="auth-switch">
            <button className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setError(""); }}>Sign in</button>
            <button className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setError(""); }}>Create account</button>
          </div>
          <form onSubmit={submit} className="auth-form">
            {mode === "register" && <label className="field-label">Your name<div className="input-wrap"><Wallet size={17} /><input name="name" placeholder="e.g. Alex Morgan" value={form.name} onChange={update} minLength={2} maxLength={80} required /></div></label>}
            <label className="field-label">Email address<div className="input-wrap"><Mail size={17} /><input name="email" type="email" placeholder="you@example.com" value={form.email} onChange={update} autoComplete="email" required /></div></label>
            <label className="field-label">Password<div className="input-wrap"><LockKeyhole size={17} /><input name="password" type={showPassword ? "text" : "password"} placeholder="At least 8 characters" value={form.password} onChange={update} minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} required /><button className="reveal-password" type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="primary-button auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in to dashboard" : "Create my account"}<ArrowRight size={17} /></button>
          </form>
          <div className="auth-safe-note"><span className="safe-icon"><LockKeyhole size={14} /></span><span>Your expenses are private and visible only to your account.</span></div>
        </div>
        <div className="auth-copyright">© YEARLY · YOUR MONEY, YOUR PICTURE</div>
      </section>
    </main>
  );
}
