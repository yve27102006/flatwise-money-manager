import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Landing });

const PLANS = [
  { name: "Free", price: "$0", items: ["The full game", "Leaderboard entry with an account", "Progress saved in your browser"], live: true },
  { name: "Pro", price: "Early access", items: ["Everything in Free", "Cloud saves across devices"], live: false, account: true },
  { name: "Classroom", price: "Planned", items: ["Teacher dashboard", "Class challenges", "Money-skill reports"], live: false },
];

function Landing() {
  return (
    <div className="app">
      <header className="bar">
        <span className="brand">Tower Tycoon</span>
        <div className="row"><a href="#plans" className="btn ghost">Plans</a><Link to="/leaderboard" className="btn ghost">Ranks</Link><Link to="/account" className="btn">Sign in</Link></div>
      </header>
      <main className="shell">
        <section className="hero">
          <div>
            <h1>Run a tower. Learn what money does.</h1>
            <p>Own a 9-home tower, earn rent, buy more towers and start businesses until you are worth ₹5 crore.</p>
            <Link to="/play" className="btn primary">Play free</Link>
          </div>
          <div className="mini" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => <i key={i} className={i === 4 || i === 9 ? "off" : ""} />)}
          </div>
        </section>
        <section id="plans" className="cards">
          {PLANS.map((p) => (
            <div className="panel" key={p.name}>
              <h2>{p.name}</h2>
              <p className="price">{p.price}</p>
              <ul className="list">{p.items.map((x) => <li key={x}>{x}</li>)}</ul>
              {p.live ? <Link to="/play" className="btn primary wide">Start playing</Link> : "account" in p ? <Link to="/account" className="btn wide">Get Pro</Link> : <button className="btn wide" disabled>Coming soon</button>}
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
