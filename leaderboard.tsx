import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { db } from "../lib/cloud";

export const Route = createFileRoute("/leaderboard")({ component: Board });

function Board() {
  const [rows, setRows] = useState<{ user_id: string; player: string; net_worth: number }[]>([]);
  const [msg, setMsg] = useState("Loading…");
  useEffect(() => {
    if (!db) return setMsg("The leaderboard isn’t set up yet.");
    void db.from("scores").select("*").order("net_worth", { ascending: false }).limit(20).then(({ data, error }) => {
      setRows(data ?? []);
      setMsg(error ? "Couldn’t load scores. Refresh to try again." : data?.length ? "" : "No winners yet. Reach ₹5 crore to be first.");
    });
  }, []);
  return (
    <div className="app">
      <header className="bar"><Link to="/" className="brand">Tower Tycoon</Link><Link to="/play" className="btn">Play</Link></header>
      <main className="shell">
        <div className="panel">
          <h2>Top tower managers</h2>
          <p>{msg}</p>
          <ol className="list">{rows.map((r, i) => <li key={r.user_id}>{i + 1}. {r.player}: ₹{r.net_worth.toLocaleString("en-IN")}</li>)}</ol>
        </div>
      </main>
    </div>
  );
}
