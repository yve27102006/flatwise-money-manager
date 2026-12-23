import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useReducer, useRef, useState } from "react";
import { currentUser, db, isPro } from "../lib/cloud";
import { BUSINESSES, GOAL, LIMIT, RENT_PLANS, SITES, UPGRADES, buyCost, inr, netWorth, newGame, price, reducer, rentOf, repairCost, running, type Plan, type State } from "../lib/game";

export const Route = createFileRoute("/play")({ component: Game });

const SAVE_KEY = "tower-tycoon-save-v2";
const MENUS = [["Manage", "🔧"], ["Market", "🏗️"], ["Shops", "🏪"], ["Diary", "📜"]] as const;
type Menu = (typeof MENUS)[number][0] | "Home" | "Restart" | null;
const SHIRTS = ["#e8505b", "#3d7df5", "#22a06b", "#f59e0b", "#9b5de5", "#0ea5b7"];
const SHOP_ICON: Record<string, string> = { tea: "🍵", laundry: "🧺", grocery: "🥕", fitness: "🏋️" };

function Game() {
  const [s, dispatch] = useReducer(reducer, undefined, newGame);
  const [menu, setMenu] = useState<Menu>(null);
  const [active, setActive] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState("Saved in this browser");
  const account = useRef({ key: SAVE_KEY, id: "", pro: false, name: "" });

  useEffect(() => {
    void (async () => {
      let saved: State | null = null;
      try {
        const user = await currentUser();
        if (user) account.current = { key: `${SAVE_KEY}:${user.id}`, id: user.id, pro: false, name: (user.email ?? "player").split("@")[0].slice(0, 20) };
        // a first sign-in carries the guest game over
        const raw = localStorage.getItem(account.current.key) ?? localStorage.getItem(SAVE_KEY);
        saved = raw ? JSON.parse(raw) : null;
        if (saved?.v !== 2) saved = null;
        if (user && db && (await isPro(user.id))) {
          const { data, error } = await db.from("saves").select("state").eq("user_id", user.id).maybeSingle();
          if (error) setSync("Cloud save unavailable. Saved in this browser");
          else {
            account.current.pro = true; // only upload after a successful read
            if (data?.state?.v === 2) saved = data.state as State;
            setSync("Cloud save on");
          }
        }
      } catch { setSync("Couldn’t load your account. Saved in this browser"); }
      if (saved) dispatch({ type: "load", state: saved });
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const { key, id, pro } = account.current;
    try { localStorage.setItem(key, JSON.stringify(s)); } catch { /* storage unavailable */ }
    if (!db || !pro) return;
    const timer = setTimeout(async () => {
      const { error } = await db!.from("saves").upsert({ user_id: id, state: s, updated_at: new Date().toISOString() });
      setSync(error ? "Cloud save failed. Saved in this browser" : "Cloud save on");
    }, 800);
    return () => clearTimeout(timer);
  }, [s, ready]);

  useEffect(() => {
    const { id, name } = account.current;
    if (!ready || s.status !== "won" || !db || !id) return;
    // keep only this player's best score
    void (async () => {
      const net = netWorth(s);
      const { data, error } = await db!.from("scores").select("net_worth").eq("user_id", id).maybeSingle();
      if (!error && (!data || net > data.net_worth)) await db!.from("scores").upsert({ user_id: id, player: name, net_worth: net });
    })();
  }, [s.status, ready]);

  const i = Math.min(active, s.towers.length - 1);
  const t = s.towers[i];
  const home = sel === null ? null : t.homes[sel];
  const worth = netWorth(s);
  const restart = () => {
    dispatch({ type: "new" }); setActive(0); setSel(null); setMenu(null);
  };

  const go = (n: number) => { setActive((n + s.towers.length) % s.towers.length); setSel(null); };
  const has = (id: string) => t.upgrades.includes(id);

  return (
    <div className="game">
      <div className="sun" /><div className="cloud" /><div className="cloud two" />

      <header className="hud">
        <Link to="/" className="chip" aria-label="Exit game">✕</Link>
        <span className="chip" data-bad={s.cash < 0}>💰 {inr(s.cash)}</span>
        <span className="chip">⭐ {inr(worth)}</span>
        <span className="chip">📅 {Math.min(s.month, LIMIT)}/{LIMIT}</span>
        <Link to="/leaderboard" className="chip" aria-label="Ranks">🏆</Link>
        <Link to="/account" className="chip" aria-label="Account">👤</Link>
        <button className="chip" aria-label="Restart" onClick={() => setMenu("Restart")}>↻</button>
        <div className="goal" title={`Goal ${inr(GOAL)}`}><i style={{ width: `${Math.max(0, Math.min(100, (worth / GOAL) * 100))}%` }} /></div>
      </header>

      <div className="news" aria-live="polite">{s.red > 0 ? `Cash is negative! ${3 - s.red} months left.` : s.log[0]}</div>

      <div className="world">
        <div className="sign">
          {s.towers.length > 1 && <button aria-label="Previous tower" onClick={() => go(i - 1)}>◀</button>}
          <b>{SITES[t.site].name}</b>
          {s.towers.length > 1 && <button aria-label="Next tower" onClick={() => go(i + 1)}>▶</button>}
        </div>
        <div className="roof">{has("solar") && <span>▦▦▦</span>}{has("cctv") && <span>📹</span>}{has("gym") && <span>🏋️</span>}</div>
        <div className={`building site${t.site} ${t.condition < 55 ? "worn" : ""}`}>
          {has("lift") && <div className="lift"><i /></div>}
          {[6, 7, 8, 3, 4, 5, 0, 1, 2].map((id) => {
            const h = t.homes[id];
            const no = `${Math.floor(id / 3) + 1}0${(id % 3) + 1}`;
            return (
              <button key={`${t.site}-${id}`} className={`room ${h.name ? "" : "empty"}`} onClick={() => { setSel(id); setMenu("Home"); }}
                aria-label={`Home ${no}: ${h.name ?? "empty"}${h.due ? ", owes rent" : ""}`}>
                <span className="no">{no}</span>
                <span className="win" />
                {h.name ? (
                  <>
                    <span className="walker" style={{ animationDelay: `-${id * 1.3}s`, animationDuration: `${6 + (id % 4)}s` }}>
                      <Npc shirt={SHIRTS[(id + t.site) % SHIRTS.length]} />
                    </span>
                    {(h.due > 0 || h.notice) && <span className="bubble">{h.notice ? "🧳" : "₹!"}</span>}
                    <span className="sofa" />
                  </>
                ) : <span className="tolet">TO LET</span>}
              </button>
            );
          })}
        </div>
        <div className="shops">
          {BUSINESSES.filter((b) => s.biz[b.id]).map((b) => (
            <button key={b.id} className="shop" onClick={() => setMenu("Shops")} aria-label={`${b.name}, level ${s.biz[b.id]}`}>
              <span className="awning" />{SHOP_ICON[b.id]}<small>{"★".repeat(s.biz[b.id])}</small>
              <Npc shirt="#333a66" />
            </button>
          ))}
        </div>
        <div className="street">
          <span className="passer"><Npc shirt="#d6336c" /></span>
          <span className="passer two"><Npc shirt="#2b8a3e" /></span>
        </div>
        {s.month > 1 && <div key={s.month} className="coins" aria-hidden="true">🪙 🪙 🪙 🪙</div>}
      </div>

      <nav className="dock">
        {MENUS.map(([name, icon]) => <button key={name} onClick={() => setMenu(name)}><span>{icon}</span>{name}</button>)}
        <button className="go" disabled={s.status !== "playing"} onClick={() => dispatch({ type: "next" })}><span>⏭️</span>Next month</button>
      </nav>

      {menu && (
        <div className="overlay" onClick={() => setMenu(null)}>
          <div className="window" role="dialog" aria-label={menu} onClick={(e) => e.stopPropagation()}>
            <button className="close" aria-label="Close" onClick={() => setMenu(null)}>✕</button>
            {menu === "Home" && home && sel !== null && (
              <>
                <h2>{home.name ? `${home.name} family` : "Empty home"}</h2>
                {home.name ? (
                  <>
                    <p className="say">“{home.notice ? "We are packing our bags." : home.due ? "Sorry, money is tight this month." : "All good here, owner ji!"}”</p>
                    <p>Owes {inr(home.due)}. Deposit held {inr(home.deposit)}.</p>
                    <div className="row">
                      <button className="btn" disabled={!home.due} onClick={() => dispatch({ type: "remind", tower: i, home: sel })}>Remind</button>
                      <button className="btn" disabled={!home.due || !home.deposit} onClick={() => dispatch({ type: "deposit", tower: i, home: sel })}>Use deposit</button>
                      <button className="btn danger" disabled={home.notice} onClick={() => dispatch({ type: "notice", tower: i, home: sel })}>Give notice</button>
                    </div>
                  </>
                ) : <p>A new family may move in next month.</p>}
              </>
            )}
            {menu === "Manage" && (
              <>
                <h2>{SITES[t.site].name}</h2>
                <p>Rent {inr(rentOf(t, s.month))} per home. Running cost {inr(running(t))}. Loan {inr(t.loan)}, EMI {inr(t.loan ? t.emi : 0)}. Condition {t.condition}%.</p>
                <label className="field">Rent level
                  <select value={t.plan} onChange={(e) => dispatch({ type: "plan", tower: i, plan: e.target.value as Plan })}>
                    {Object.entries(RENT_PLANS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </label>
                <div className="row">
                  <button className="btn" disabled={t.condition >= 100 || s.cash < repairCost(t)} onClick={() => dispatch({ type: "repair", tower: i })}>Repair for {inr(repairCost(t))}</button>
                  <button className="btn" onClick={() => dispatch({ type: "insure", tower: i })}>{t.insured ? "Cancel insurance" : "Insure, ₹3,000 a month"}</button>
                </div>
                {UPGRADES.map((u) => (
                  <div className="item" key={u.id}>
                    <span><b>{u.name}</b><br />{u.note}</span>
                    <button className="btn primary" disabled={has(u.id) || s.cash < u.cost} onClick={() => dispatch({ type: "upgrade", tower: i, id: u.id })}>{has(u.id) ? "Added" : inr(u.cost)}</button>
                  </div>
                ))}
              </>
            )}
            {menu === "Market" && (
              <>
                <h2>Buy towers</h2>
                {SITES.map((site, n) => {
                  const mine = s.towers.some((x) => x.site === n);
                  return (
                    <div className="item" key={site.name}>
                      <span><b>{site.name}</b><br />Price {inr(price(n, s.month))}, rent {inr(site.rent)}</span>
                      <button className="btn primary" disabled={mine || s.cash < buyCost(n, s.month)} onClick={() => { dispatch({ type: "buy", site: n }); setActive(s.towers.length); setMenu(null); setSel(null); }}>
                        {mine ? "Owned" : `${inr(buyCost(n, s.month))} down`}
                      </button>
                    </div>
                  );
                })}
              </>
            )}
            {menu === "Shops" && (
              <>
                <h2>Businesses</h2>
                {BUSINESSES.map((b) => {
                  const level = s.biz[b.id] ?? 0;
                  const locked = s.towers.length < b.towers;
                  return (
                    <div className="item" key={b.id}>
                      <span><b>{SHOP_ICON[b.id]} {b.name} {"★".repeat(level)}</b><br />About {inr(b.profit)} a month per level{b.swing > 1 && ", high risk"}</span>
                      <button className="btn primary" disabled={locked || level >= 3 || s.cash < b.cost} onClick={() => dispatch({ type: "business", id: b.id })}>
                        {locked ? `Needs ${b.towers} towers` : level >= 3 ? "Max" : inr(b.cost)}
                      </button>
                    </div>
                  );
                })}
              </>
            )}
            {menu === "Restart" && (<><h2>Start again?</h2><p>This erases your current game.</p><button className="btn danger wide" onClick={restart}>Erase and restart</button></>)}
            {menu === "Diary" && (<><h2>Diary</h2><p>{sync}</p><ul className="list">{s.log.map((m, n) => <li key={n}>{m}</li>)}</ul></>)}
          </div>
        </div>
      )}

      {s.status !== "playing" && (
        <div className="overlay"><div className="window">
          <h2>{s.status === "won" ? "You are a property tycoon" : s.red >= 3 ? "The bank took over" : "Time ran out"}</h2>
          <p>Month {s.month - 1}. Net worth {inr(worth)}.</p>
          <button className="btn primary wide" onClick={restart}>Play again</button>
        </div></div>
      )}
    </div>
  );
}

function Npc({ shirt }: { shirt: string }) {
  return (
    <svg className="npc" viewBox="0 0 10 16" aria-hidden="true" shapeRendering="crispEdges">
      <path fill="#3a2418" d="M2 0h6v3H2z" />
      <path fill="#e8b48a" d="M3 2h4v4H3z" />
      <path fill="#171a33" d="M4 3h1v1H4zM6 3h1v1H6z" />
      <path fill={shirt} d="M2 6h6v5H2zM1 7h1v3H1zM8 7h1v3H8z" />
      <path className="leg" fill="#23264f" d="M3 11h2v5H3z" />
      <path className="leg b" fill="#23264f" d="M5 11h2v5H5z" />
    </svg>
  );
}
