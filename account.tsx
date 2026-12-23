import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { currentUser, db, isPro } from "../lib/cloud";

export const Route = createFileRoute("/account")({ component: Account });

function Account() {
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null);
  const [pro, setPro] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const link = import.meta.env.VITE_PRO_PAYMENT_LINK;

  const refresh = async () => {
    const u = await currentUser();
    setUser(u);
    setPro(u ? await isPro(u.id) : false);
  };
  useEffect(() => { void refresh(); }, []);

  const auth = async (create: boolean) => {
    if (!db) return;
    const creds = { email, password };
    const { data, error } = create ? await db.auth.signUp(creds) : await db.auth.signInWithPassword(creds);
    setMsg(error ? error.message : data.session ? "" : "Check your email to confirm your account.");
    await refresh();
  };

  return (
    <div className="app">
      <header className="bar"><Link to="/" className="brand">Tower Tycoon</Link><Link to="/play" className="btn">Play</Link></header>
      <main className="shell">
        <div className="panel modal" style={{ margin: "auto" }}>
          <h2>Account</h2>
          {!db ? <p>Accounts aren’t set up yet. You can still play, and progress stays in this browser.</p>
          : user ? (
            <>
              <p>{user.email}. Plan: {pro ? "Pro" : "Free"}.</p>
              {!pro && link && <a className="btn primary wide" href={link}>Pay for Pro</a>}
              {!pro && <p>Pro is switched on after your payment is checked.</p>}
              <button className="btn wide" onClick={async () => { await db?.auth.signOut(); await refresh(); }}>Sign out</button>
            </>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void auth(false); }}>
              <label className="field">Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="field">Password<input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              <div className="row">
                <button className="btn primary">Sign in</button>
                <button type="button" className="btn" onClick={() => void auth(true)}>Create account</button>
              </div>
            </form>
          )}
          <p role="status">{msg}</p>
        </div>
      </main>
    </div>
  );
}
