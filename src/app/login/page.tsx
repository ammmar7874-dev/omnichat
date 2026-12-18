"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("demo@omnichat.app");
  const [password, setPassword] = useState("demo1234");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { setError("That email does not look complete — check for a missing @ or domain."); return; }
    if (password.length < 6) { setError("Password needs at least 6 characters. The demo password is demo1234."); return; }
    setBusy(true); setError("");
    try { localStorage.setItem("omnichat-session", JSON.stringify({ email, at: Date.now() })); } catch {}
    setTimeout(() => router.push("/app"), 420);
  };

  return (
    <main className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="brand-logo lg" src="/logo.png" alt="OmniChat champagne crest" />
        <Link href="/" className="logo">Omni<em>Chat</em></Link>
        <h1>Welcome back to the champagne salon</h1>
        <p style={{ color: "var(--muted)", margin: 0 }}>Your table is kept exactly as you left it — conversations, personas and keys live in this browser.</p>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </div>
        {error && <div className="form-err" role="alert">{error}</div>}
        <button className="btn" style={{ width: "100%", justifyContent: "center", marginTop: "1.4rem" }} disabled={busy}>
          {busy ? "Opening the salon…" : "Enter"}
        </button>
        <div className="demo-box">
          <b>Demo credentials</b> — pre-filled above.<br />
          <code>demo@omnichat.app</code> / <code>demo1234</code><br />
          <span style={{ color: "var(--muted)" }}>Any email works in demo mode; live free AI answers with no key once you are in.</span>
        </div>
        <p style={{ textAlign: "center", marginTop: "1.2rem", fontSize: ".9rem" }}>
          <Link href="/">← Back to the front page</Link>
        </p>
      </form>
    </main>
  );
}
