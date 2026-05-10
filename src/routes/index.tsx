import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";

export const Route = createFileRoute("/")({
  component: Game,
});

// ---------- Types ----------
type FlatStatus = "paid" | "due" | "late" | "vacant" | "evicting";
type Tenant = {
  id: number;
  name: string;
  floor: number;
  unit: string;
  rent: number;
  status: FlatStatus;
  monthsLate: number;
  happiness: number; // 0-100
  reliability: number; // 0-1, hidden chance to pay on time
};

type LogEntry = { id: number; month: number; text: string; tone: "good" | "bad" | "info" | "gold" };

type Upgrade = {
  id: string;
  name: string;
  desc: string;
  cost: number;
  owned: boolean;
  effect: string;
};

type State = {
  cash: number;
  bank: number; // savings, earns small interest
  loan: number; // owed, accrues interest
  reputation: number; // 0-100
  month: number;
  tenants: Tenant[];
  upgrades: Upgrade[];
  baseExpense: { cleaning: number; water: number; electricity: number; maintenance: number };
  log: LogEntry[];
  gameOver: boolean;
  insurance: boolean;
};

// ---------- Helpers ----------
const NAMES = ["Aisha","Liam","Priya","Marcus","Yuki","Diego","Fatima","Noah","Chen","Olu","Sofia","Hugo","Mira","Kai","Zara","Jonas","Nadia","Theo","Ines","Ravi"];
const rand = (a: number, b: number) => Math.random() * (b - a) + a;
const ri = (a: number, b: number) => Math.floor(rand(a, b + 1));
const fmt = (n: number) => `$${Math.round(n).toLocaleString()}`;

let UID = 1;
const newTenant = (floor: number, unit: string): Tenant => ({
  id: UID++,
  name: NAMES[ri(0, NAMES.length - 1)],
  floor,
  unit,
  rent: 800 + floor * 120,
  status: "paid",
  monthsLate: 0,
  happiness: ri(60, 90),
  reliability: rand(0.7, 0.97),
});

const initialTenants = (): Tenant[] => {
  const t: Tenant[] = [];
  for (let f = 1; f <= 4; f++) for (const u of ["A", "B"]) t.push(newTenant(f, u));
  return t;
};

const INITIAL_UPGRADES: Upgrade[] = [
  { id: "solar", name: "Solar Panels", desc: "Cuts electricity bill 50%", cost: 4500, owned: false, effect: "elec-50" },
  { id: "filter", name: "Water Recycler", desc: "Cuts water bill 40%", cost: 3000, owned: false, effect: "water-40" },
  { id: "gym", name: "Rooftop Gym", desc: "+10 happiness all tenants", cost: 5500, owned: false, effect: "happy+10" },
  { id: "smart", name: "Smart Locks", desc: "+8 reliability boost", cost: 2800, owned: false, effect: "rel+" },
  { id: "lobby", name: "Marble Lobby", desc: "+15% rent on next signing", cost: 7000, owned: false, effect: "rent+" },
  { id: "expand", name: "Add 5th Floor (2 units)", desc: "Two new premium flats", cost: 12000, owned: false, effect: "expand" },
];

const init: State = {
  cash: 5000,
  bank: 0,
  loan: 0,
  reputation: 70,
  month: 1,
  tenants: initialTenants(),
  upgrades: INITIAL_UPGRADES,
  baseExpense: { cleaning: 400, water: 600, electricity: 900, maintenance: 350 },
  log: [{ id: UID++, month: 0, text: "You inherited a 4-floor walk-up. Make it pay.", tone: "info" }],
  gameOver: false,
  insurance: false,
};

// ---------- Reducer ----------
type Action =
  | { type: "ADVANCE" }
  | { type: "REMIND"; id: number }
  | { type: "EVICT"; id: number }
  | { type: "REPAIR"; id: number }
  | { type: "BUY"; upgradeId: string }
  | { type: "DEPOSIT"; amount: number }
  | { type: "WITHDRAW"; amount: number }
  | { type: "BORROW"; amount: number }
  | { type: "REPAY"; amount: number }
  | { type: "INSURE" }
  | { type: "RESET" };

const log = (s: State, text: string, tone: LogEntry["tone"] = "info"): LogEntry[] =>
  [{ id: UID++, month: s.month, text, tone }, ...s.log].slice(0, 40);

function expenses(s: State) {
  let { cleaning, water, electricity, maintenance } = s.baseExpense;
  if (s.upgrades.find((u) => u.id === "solar")?.owned) electricity *= 0.5;
  if (s.upgrades.find((u) => u.id === "filter")?.owned) water *= 0.6;
  return { cleaning, water, electricity, maintenance, total: cleaning + water + electricity + maintenance };
}

function reducer(s: State, a: Action): State {
  if (s.gameOver && a.type !== "RESET") return s;
  switch (a.type) {
    case "ADVANCE": {
      let cash = s.cash;
      let rep = s.reputation;
      let entries: LogEntry[] = s.log;
      let collected = 0;
      let newLate = 0;

      const tenants: Tenant[] = s.tenants.map((t) => {
        if (t.status === "vacant" || t.status === "evicting") return t;
        const willPay = Math.random() < t.reliability * (0.6 + s.reputation / 250);
        if (willPay) {
          collected += t.rent;
          return { ...t, status: "paid", monthsLate: 0, happiness: Math.min(100, t.happiness + 1) };
        } else {
          newLate++;
          const monthsLate = t.monthsLate + 1;
          const status: FlatStatus = monthsLate >= 2 ? "late" : "due";
          return { ...t, status, monthsLate, happiness: Math.max(0, t.happiness - 2) };
        }
      });

      cash += collected;
      const exp = expenses(s);
      cash -= exp.total;

      // Random event
      let eventText: string | null = null;
      let eventTone: LogEntry["tone"] = "info";
      const roll = Math.random();
      if (roll < 0.12) {
        const cost = ri(600, 1800);
        if (s.insurance) {
          eventText = `🚿 Burst pipe! Insurance covered ${fmt(cost)}.`;
          eventTone = "good";
        } else {
          cash -= cost;
          eventText = `🚿 Burst pipe! Emergency repair cost ${fmt(cost)}.`;
          eventTone = "bad";
        }
      } else if (roll < 0.18) {
        const bonus = ri(400, 1100);
        cash += bonus;
        eventText = `📈 Property values rising! Bonus appraisal: ${fmt(bonus)}.`;
        eventTone = "gold";
      } else if (roll < 0.24) {
        rep = Math.max(0, rep - 5);
        eventText = `📰 Local complaint about noise. Reputation -5.`;
        eventTone = "bad";
      } else if (roll < 0.30) {
        rep = Math.min(100, rep + 4);
        eventText = `🌟 Great review online. Reputation +4.`;
        eventTone = "good";
      }

      // Bank interest & loan interest
      const bankInterest = s.bank * 0.005;
      const loanInterest = s.loan * 0.025;
      cash -= loanInterest;

      // Reputation decays slightly with late tenants
      rep = Math.max(0, Math.min(100, rep - newLate * 0.5));

      entries = log({ ...s, log: entries }, `Month ${s.month}: collected ${fmt(collected)}, expenses ${fmt(exp.total)}.`, "info");
      if (loanInterest > 0) entries = log({ ...s, log: entries }, `Loan interest charged: ${fmt(loanInterest)}.`, "bad");
      if (bankInterest > 0) entries = log({ ...s, log: entries }, `Savings interest earned: ${fmt(bankInterest)}.`, "good");
      if (eventText) entries = log({ ...s, log: entries }, eventText, eventTone);

      const gameOver = cash < -3000 && s.loan > 8000;
      if (gameOver) entries = log({ ...s, log: entries }, `💀 Bankrupt. The bank seized the building.`, "bad");

      return {
        ...s,
        cash,
        bank: s.bank + bankInterest,
        reputation: rep,
        month: s.month + 1,
        tenants,
        log: entries,
        gameOver,
      };
    }
    case "REMIND": {
      const tenants: Tenant[] = s.tenants.map((t) => {
        if (t.id !== a.id || (t.status !== "due" && t.status !== "late")) return t;
        return Math.random() < 0.55
          ? { ...t, status: "paid", monthsLate: 0 }
          : { ...t, happiness: Math.max(0, t.happiness - 5) };
      });
      const target = tenants.find((t) => t.id === a.id);
      const paid = target?.status === "paid";
      const cash = paid && target ? s.cash + target.rent : s.cash;
      return {
        ...s,
        cash,
        tenants,
        log: log(s, paid ? `📞 Reminded ${target?.name} — they paid!` : `📞 Reminder ignored. Tenant grumpy.`, paid ? "good" : "bad"),
      };
    }
    case "EVICT": {
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t) return s;
      const cost = 800;
      const tenants = s.tenants.map((x) => (x.id === a.id ? { ...x, status: "vacant" as FlatStatus, name: "—", monthsLate: 0 } : x));
      // Auto re-list next month: schedule new tenant
      setTimeout(() => {}, 0);
      return {
        ...s,
        cash: s.cash - cost,
        reputation: Math.max(0, s.reputation - 6),
        tenants,
        log: log(s, `⚖️ Evicted ${t.name} (legal cost ${fmt(cost)}). Unit vacant.`, "bad"),
      };
    }
    case "REPAIR": {
      // Re-list a vacant flat with a new tenant
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t || t.status !== "vacant") return s;
      const rentBoost = s.upgrades.find((u) => u.id === "lobby")?.owned ? 1.15 : 1;
      const newT = { ...newTenant(t.floor, t.unit), id: t.id, rent: Math.round((800 + t.floor * 120) * rentBoost) };
      const tenants = s.tenants.map((x) => (x.id === a.id ? newT : x));
      return { ...s, tenants, log: log(s, `🔑 New tenant signed: ${newT.name} (${fmt(newT.rent)}/mo).`, "good") };
    }
    case "BUY": {
      const u = s.upgrades.find((x) => x.id === a.upgradeId);
      if (!u || u.owned || s.cash < u.cost) return s;
      let upgrades = s.upgrades.map((x) => (x.id === u.id ? { ...x, owned: true } : x));
      let tenants = s.tenants;
      if (u.effect === "happy+10") tenants = tenants.map((t) => ({ ...t, happiness: Math.min(100, t.happiness + 10) }));
      if (u.effect === "rel+") tenants = tenants.map((t) => ({ ...t, reliability: Math.min(0.99, t.reliability + 0.08) }));
      if (u.effect === "expand") {
        tenants = [...tenants, newTenant(5, "A"), newTenant(5, "B")];
      }
      return { ...s, cash: s.cash - u.cost, upgrades, tenants, log: log(s, `🏗️ Built: ${u.name}.`, "gold") };
    }
    case "DEPOSIT": {
      const amt = Math.min(a.amount, s.cash);
      if (amt <= 0) return s;
      return { ...s, cash: s.cash - amt, bank: s.bank + amt, log: log(s, `🏦 Deposited ${fmt(amt)}.`, "info") };
    }
    case "WITHDRAW": {
      const amt = Math.min(a.amount, s.bank);
      if (amt <= 0) return s;
      return { ...s, cash: s.cash + amt, bank: s.bank - amt, log: log(s, `🏦 Withdrew ${fmt(amt)}.`, "info") };
    }
    case "BORROW": {
      if (a.amount <= 0) return s;
      return { ...s, cash: s.cash + a.amount, loan: s.loan + a.amount, log: log(s, `💳 Took loan ${fmt(a.amount)} (2.5%/mo).`, "bad") };
    }
    case "REPAY": {
      const amt = Math.min(a.amount, s.cash, s.loan);
      if (amt <= 0) return s;
      return { ...s, cash: s.cash - amt, loan: s.loan - amt, log: log(s, `💳 Repaid loan ${fmt(amt)}.`, "good") };
    }
    case "INSURE": {
      if (s.insurance || s.cash < 1500) return s;
      return { ...s, cash: s.cash - 1500, insurance: true, log: log(s, `🛡️ Insurance purchased — covers emergencies.`, "good") };
    }
    case "RESET":
      return { ...init, log: [{ id: UID++, month: 0, text: "Fresh start. Lease the building right.", tone: "info" }] };
  }
}

// ---------- UI ----------
function Stat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="glass rounded-xl p-4">
      <div className="text-[11px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular ${accent ?? ""}`}>{value}</div>
    </div>
  );
}

function Bar({ value, color = "bg-accent" }: { value: number; color?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
      <div className={`h-full ${color}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

function Game() {
  const [s, dispatch] = useReducer(reducer, init);
  const [tab, setTab] = useState<"tower" | "bank" | "shop" | "log">("tower");
  const exp = useMemo(() => expenses(s), [s]);
  const occupied = s.tenants.filter((t) => t.status !== "vacant").length;
  const monthlyIncome = s.tenants.reduce((sum, t) => (t.status !== "vacant" ? sum + t.rent : sum), 0);
  const netCashflow = monthlyIncome - exp.total - s.loan * 0.025 + s.bank * 0.005;

  const [floater, setFloater] = useState<{ id: number; text: string; tone: string } | null>(null);
  const prevCash = useRef(s.cash);
  useEffect(() => {
    const delta = s.cash - prevCash.current;
    if (Math.abs(delta) > 1) {
      setFloater({ id: Date.now(), text: `${delta > 0 ? "+" : ""}${fmt(delta)}`, tone: delta > 0 ? "good" : "bad" });
    }
    prevCash.current = s.cash;
  }, [s.cash]);

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 pb-24 md:px-8">
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-primary to-accent text-primary-foreground font-bold">T</div>
            <div>
              <h1 className="text-2xl font-bold gold-text leading-none">Tower Tycoon</h1>
              <p className="text-xs text-muted-foreground">Building management × cashflow strategy</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-full glass px-3 py-1.5 text-xs tabular">Month <span className="font-bold text-primary">{s.month}</span></div>
          <button
            onClick={() => dispatch({ type: "ADVANCE" })}
            disabled={s.gameOver}
            className="pulse-glow rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-lg transition hover:opacity-90 disabled:opacity-40"
          >
            Advance Month →
          </button>
        </div>
      </header>

      {/* Stats */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="relative">
          <Stat label="Cash" value={fmt(s.cash)} accent="cash-text" />
          {floater && (
            <div
              key={floater.id}
              className={`pointer-events-none absolute right-3 top-3 animate-float-up text-sm font-bold ${
                floater.tone === "good" ? "text-accent" : "text-destructive"
              }`}
            >
              {floater.text}
            </div>
          )}
        </div>
        <Stat label="Savings" value={fmt(s.bank)} />
        <Stat label="Loan" value={fmt(s.loan)} accent={s.loan > 0 ? "text-destructive" : ""} />
        <Stat label="Reputation" value={`${Math.round(s.reputation)}/100`} />
        <Stat label="Net / Month" value={fmt(netCashflow)} accent={netCashflow >= 0 ? "cash-text" : "text-destructive"} />
      </section>

      {/* Tabs */}
      <nav className="mt-8 flex gap-1 rounded-xl glass p-1 w-fit">
        {(["tower", "bank", "shop", "log"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-4 py-2 text-sm font-medium capitalize transition ${
              tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t === "tower" ? "🏢 Tower" : t === "bank" ? "🏦 Bank" : t === "shop" ? "🛠️ Upgrades" : "📜 Log"}
          </button>
        ))}
      </nav>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr,360px]">
        <section>
          {tab === "tower" && <TowerView s={s} dispatch={dispatch} />}
          {tab === "bank" && <BankView s={s} dispatch={dispatch} />}
          {tab === "shop" && <ShopView s={s} dispatch={dispatch} />}
          {tab === "log" && <LogView s={s} />}
        </section>

        {/* Side panel */}
        <aside className="space-y-4">
          <div className="glass rounded-xl p-5">
            <h3 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">Monthly Bills</h3>
            <ul className="mt-3 space-y-2 text-sm">
              <Row label="🧹 Cleaning" v={fmt(exp.cleaning)} />
              <Row label="💧 Water" v={fmt(exp.water)} />
              <Row label="⚡ Electricity" v={fmt(exp.electricity)} />
              <Row label="🔧 Maintenance" v={fmt(exp.maintenance)} />
              <div className="my-2 h-px bg-border" />
              <Row label="Total" v={fmt(exp.total)} bold />
              <Row label="Expected Income" v={fmt(monthlyIncome)} good />
            </ul>
          </div>

          <div className="glass rounded-xl p-5">
            <h3 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">Building</h3>
            <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div><div className="text-xs text-muted-foreground">Occupied</div><div className="text-xl font-bold tabular">{occupied}/{s.tenants.length}</div></div>
              <div><div className="text-xs text-muted-foreground">Insured</div><div className="text-xl font-bold">{s.insurance ? "✅" : "—"}</div></div>
            </div>
            <div className="mt-3"><div className="text-xs text-muted-foreground mb-1">Reputation</div><Bar value={s.reputation} color="bg-primary" /></div>
          </div>

          <div className="glass rounded-xl p-5 border-primary/30">
            <h3 className="text-sm font-semibold gold-text">💡 Tip</h3>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              Park surplus cash in <b className="text-foreground">Savings</b> for interest. Avoid loans unless an upgrade pays back fast. Late tenants? Remind first — eviction tanks reputation.
            </p>
          </div>
        </aside>
      </div>

      {s.gameOver && <GameOver onReset={() => dispatch({ type: "RESET" })} months={s.month} />}
    </main>
  );
}

function Row({ label, v, bold, good }: { label: string; v: string; bold?: boolean; good?: boolean }) {
  return (
    <li className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={`tabular ${bold ? "font-bold" : ""} ${good ? "cash-text font-semibold" : ""}`}>{v}</span>
    </li>
  );
}

// ---------- Tower ----------
function TowerView({ s, dispatch }: { s: State; dispatch: React.Dispatch<Action> }) {
  const floors = Array.from(new Set(s.tenants.map((t) => t.floor))).sort((a, b) => b - a);
  return (
    <div className="space-y-3">
      {floors.map((floor) => (
        <div key={floor} className="glass rounded-xl p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display font-semibold">Floor {floor}</h3>
            <span className="text-xs text-muted-foreground tabular">Base rent {fmt(800 + floor * 120)}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {s.tenants.filter((t) => t.floor === floor).map((t) => (
              <FlatCard key={t.id} t={t} dispatch={dispatch} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function FlatCard({ t, dispatch }: { t: Tenant; dispatch: React.Dispatch<Action> }) {
  const statusColor: Record<FlatStatus, string> = {
    paid: "bg-accent/15 text-accent border-accent/30",
    due: "bg-warning/15 text-warning border-warning/30",
    late: "bg-destructive/15 text-destructive border-destructive/30",
    vacant: "bg-muted text-muted-foreground border-border",
    evicting: "bg-destructive/20 text-destructive border-destructive/40",
  };
  return (
    <div className="rounded-lg border border-border bg-card/50 p-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-semibold">{t.status === "vacant" ? "Vacant Unit" : t.name}</div>
          <div className="text-xs text-muted-foreground">Apt {t.floor}{t.unit} · {fmt(t.rent)}/mo</div>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${statusColor[t.status]}`}>
          {t.status === "late" ? `${t.monthsLate}mo late` : t.status}
        </span>
      </div>

      {t.status !== "vacant" && (
        <div className="mt-3">
          <div className="flex justify-between text-[10px] text-muted-foreground mb-1">
            <span>Happiness</span><span>{Math.round(t.happiness)}</span>
          </div>
          <Bar value={t.happiness} color={t.happiness > 60 ? "bg-accent" : t.happiness > 30 ? "bg-warning" : "bg-destructive"} />
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {(t.status === "due" || t.status === "late") && (
          <button onClick={() => dispatch({ type: "REMIND", id: t.id })}
            className="rounded-md bg-secondary px-3 py-1.5 text-xs font-medium hover:bg-secondary/70">
            📞 Remind
          </button>
        )}
        {t.status === "late" && t.monthsLate >= 2 && (
          <button onClick={() => dispatch({ type: "EVICT", id: t.id })}
            className="rounded-md bg-destructive/20 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/30">
            ⚖️ Evict ($800)
          </button>
        )}
        {t.status === "vacant" && (
          <button onClick={() => dispatch({ type: "REPAIR", id: t.id })}
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-bold text-accent-foreground hover:opacity-90">
            🔑 List & Sign
          </button>
        )}
      </div>
    </div>
  );
}

// ---------- Bank ----------
function BankView({ s, dispatch }: { s: State; dispatch: React.Dispatch<Action> }) {
  const [dep, setDep] = useState(1000);
  const [wd, setWd] = useState(500);
  const [borrow, setBorrow] = useState(2000);
  const [repay, setRepay] = useState(500);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="🏦 Savings" sub="Earns 0.5% / month">
        <div className="text-3xl font-bold cash-text tabular">{fmt(s.bank)}</div>
        <NumberRow value={dep} setValue={setDep} max={s.cash} label="Deposit" />
        <button onClick={() => dispatch({ type: "DEPOSIT", amount: dep })} className="w-full rounded-md bg-accent px-3 py-2 text-sm font-bold text-accent-foreground">Deposit</button>
        <NumberRow value={wd} setValue={setWd} max={s.bank} label="Withdraw" />
        <button onClick={() => dispatch({ type: "WITHDRAW", amount: wd })} className="w-full rounded-md bg-secondary px-3 py-2 text-sm font-medium">Withdraw</button>
      </Panel>

      <Panel title="💳 Loans" sub="2.5% / month interest">
        <div className="text-3xl font-bold tabular text-destructive">{fmt(s.loan)}</div>
        <NumberRow value={borrow} setValue={setBorrow} max={20000} label="Borrow" />
        <button onClick={() => dispatch({ type: "BORROW", amount: borrow })} className="w-full rounded-md bg-destructive/80 px-3 py-2 text-sm font-bold text-destructive-foreground">Take Loan</button>
        <NumberRow value={repay} setValue={setRepay} max={Math.min(s.cash, s.loan)} label="Repay" />
        <button onClick={() => dispatch({ type: "REPAY", amount: repay })} className="w-full rounded-md bg-secondary px-3 py-2 text-sm font-medium">Repay</button>
      </Panel>

      <Panel title="🛡️ Insurance" sub="One-time $1,500 — covers emergencies forever">
        <button
          onClick={() => dispatch({ type: "INSURE" })}
          disabled={s.insurance || s.cash < 1500}
          className="w-full rounded-md bg-primary px-3 py-3 text-sm font-bold text-primary-foreground disabled:opacity-40"
        >
          {s.insurance ? "✅ Already Insured" : "Buy Insurance — $1,500"}
        </button>
        <p className="text-xs text-muted-foreground">Burst pipes, broken elevators, fires. Without coverage, one event can sink you.</p>
      </Panel>

      <Panel title="📊 Risk Profile" sub="Where you stand right now">
        <ul className="space-y-2 text-sm">
          <Row label="Liquid runway" v={`${Math.max(0, Math.floor(s.cash / Math.max(1, expenses(s).total)))} months`} />
          <Row label="Debt-to-cash" v={s.cash > 0 ? `${(s.loan / s.cash).toFixed(2)}x` : "∞"} />
          <Row label="Vacancy" v={`${s.tenants.filter(t=>t.status==="vacant").length} units`} />
        </ul>
      </Panel>
    </div>
  );
}

function NumberRow({ value, setValue, max, label }: { value: number; setValue: (n: number) => void; max: number; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <label className="w-20 text-xs text-muted-foreground">{label}</label>
      <input
        type="number"
        value={value}
        onChange={(e) => setValue(Math.max(0, Math.min(max, +e.target.value || 0)))}
        className="w-full rounded-md border border-border bg-input px-3 py-2 text-sm tabular outline-none focus:border-primary"
      />
    </div>
  );
}

function Panel({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="glass rounded-xl p-5 space-y-3">
      <div>
        <h3 className="font-display font-semibold">{title}</h3>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

// ---------- Shop ----------
function ShopView({ s, dispatch }: { s: State; dispatch: React.Dispatch<Action> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {s.upgrades.map((u) => (
        <div key={u.id} className={`glass rounded-xl p-5 ${u.owned ? "opacity-60" : ""}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display font-semibold">{u.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{u.desc}</p>
            </div>
            <span className="rounded-md bg-primary/20 px-2 py-1 text-xs font-bold text-primary tabular">{fmt(u.cost)}</span>
          </div>
          <button
            onClick={() => dispatch({ type: "BUY", upgradeId: u.id })}
            disabled={u.owned || s.cash < u.cost}
            className="mt-4 w-full rounded-md bg-primary px-3 py-2 text-sm font-bold text-primary-foreground disabled:opacity-40"
          >
            {u.owned ? "Owned ✓" : s.cash < u.cost ? "Not enough cash" : "Build"}
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------- Log ----------
function LogView({ s }: { s: State }) {
  const tone = (t: LogEntry["tone"]) =>
    t === "good" ? "text-accent" : t === "bad" ? "text-destructive" : t === "gold" ? "gold-text" : "text-muted-foreground";
  return (
    <div className="glass rounded-xl p-5">
      <h3 className="font-display font-semibold mb-3">Activity Log</h3>
      <ul className="space-y-2 text-sm">
        {s.log.map((e) => (
          <li key={e.id} className="flex gap-3">
            <span className="w-12 shrink-0 tabular text-xs text-muted-foreground">M{e.month}</span>
            <span className={tone(e.tone)}>{e.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- Game over ----------
function GameOver({ onReset, months }: { onReset: () => void; months: number }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 backdrop-blur-sm p-4">
      <div className="glass max-w-md rounded-2xl p-8 text-center">
        <h2 className="text-3xl font-bold gold-text">Game Over</h2>
        <p className="mt-2 text-muted-foreground">You ran the tower for <b className="text-foreground tabular">{months} months</b> before going under.</p>
        <p className="mt-4 text-sm text-muted-foreground">Lessons: keep a cash buffer, insure early, don't over-leverage.</p>
        <button onClick={onReset} className="mt-6 rounded-lg bg-primary px-6 py-3 font-bold text-primary-foreground">Play Again</button>
      </div>
    </div>
  );
}
