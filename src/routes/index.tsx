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
  avatar: string; // emoji portrait
  archetype: string;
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

type Dialog = { speaker: string; avatar: string; text: string; tone?: "good" | "bad" | "info" | "gold" } | null;

type State = {
  cash: number;
  bank: number;
  loan: number;
  reputation: number;
  month: number;
  tenants: Tenant[];
  upgrades: Upgrade[];
  baseExpense: { cleaning: number; water: number; electricity: number; maintenance: number };
  log: LogEntry[];
  gameOver: boolean;
  victory: boolean;
  insurance: boolean;
  hydrated: boolean;
  dialog: Dialog;
  chapter: number;
};

// ---------- Helpers ----------
const NAMES = ["Yuki","Hiro","Sakura","Akira","Rei","Kenji","Mika","Daichi","Hana","Sora","Kaito","Aoi","Ren","Yui","Haru","Ichika","Riku","Mei","Tsubasa","Nao"];
const ARCHETYPES = ["Shy Artist","Ramen Chef","Salaryman","Idol Trainee","Gamer","Coffee Owner","Med Student","Game Dev","Florist","Cat Café Owner"];
const AVATARS = ["🦊","🐱","🐰","🐼","🦝","🐧","🐺","🦄","🐸","🐯","🦁","🐹","🐨","🐻","🦉"];

const rand = (a: number, b: number) => Math.random() * (b - a) + a;
const ri = (a: number, b: number) => Math.floor(rand(a, b + 1));
const fmt = (n: number) => `$${Math.round(n).toLocaleString()}`;
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

let UID = 1;

// Deterministic tenant for SSR-safe initial state (no Math.random)
const seedTenant = (id: number, floor: number, unit: string): Tenant => ({
  id,
  name: NAMES[id % NAMES.length],
  avatar: AVATARS[id % AVATARS.length],
  archetype: ARCHETYPES[id % ARCHETYPES.length],
  floor,
  unit,
  rent: 700 + floor * 110,
  status: "paid",
  monthsLate: 0,
  happiness: 70,
  reliability: 0.78,
});

const initialTenants = (): Tenant[] => {
  const t: Tenant[] = [];
  let id = 1;
  for (let f = 1; f <= 4; f++) for (const u of ["A", "B"]) t.push(seedTenant(id++, f, u));
  UID = id;
  return t;
};

// Random tenant for client-side use only
const newTenant = (floor: number, unit: string): Tenant => {
  const id = UID++;
  return {
    id,
    name: pick(NAMES),
    avatar: pick(AVATARS),
    archetype: pick(ARCHETYPES),
    floor,
    unit,
    rent: 700 + floor * 110,
    status: "paid",
    monthsLate: 0,
    happiness: ri(50, 85),
    reliability: rand(0.55, 0.88),
  };
};

const INITIAL_UPGRADES: Upgrade[] = [
  { id: "solar", name: "☀️ Solar Panels", desc: "Cuts electricity bill 50%", cost: 5500, owned: false, effect: "elec-50" },
  { id: "filter", name: "💧 Water Recycler", desc: "Cuts water bill 40%", cost: 3800, owned: false, effect: "water-40" },
  { id: "garden", name: "🌸 Sakura Courtyard", desc: "+15 happiness all tenants", cost: 6500, owned: false, effect: "happy+15" },
  { id: "smart", name: "🔐 Smart Locks", desc: "+8% reliability boost", cost: 3200, owned: false, effect: "rel+" },
  { id: "lobby", name: "🏯 Marble Lobby", desc: "+15% rent on next signing", cost: 8500, owned: false, effect: "rent+" },
  { id: "expand", name: "🏗️ Add 5th Floor (2 units)", desc: "Two new premium flats", cost: 16000, owned: false, effect: "expand" },
];

const init: State = {
  cash: 2800,
  bank: 0,
  loan: 0,
  reputation: 60,
  month: 1,
  tenants: initialTenants(),
  upgrades: INITIAL_UPGRADES,
  baseExpense: { cleaning: 500, water: 750, electricity: 1100, maintenance: 500 },
  log: [{ id: UID++, month: 0, text: "Sakura Heights — your late grandfather's tower. The deed is in your name now.", tone: "info" }],
  gameOver: false,
  victory: false,
  insurance: false,
  hydrated: false,
  dialog: null,
  chapter: 0,
};

// ---------- Story / Dialog ----------
const NARRATOR = { speaker: "Narrator", avatar: "📖" };
const YUKI = { speaker: "Yuki (Caretaker)", avatar: "🦊" };

const INTRO_DIALOG: NonNullable<Dialog>[] = [
  { ...NARRATOR, text: "Spring, Tokyo. The cherry blossoms are falling on Sakura Heights — a 4-floor walk-up bleeding money since your grandfather passed.", tone: "info" },
  { ...YUKI, text: "Welcome home, manager-san. I'm Yuki, the caretaker. I... I won't lie to you. We have $2,800 in cash and bills due at month's end.", tone: "info" },
  { ...YUKI, text: "Tenants are unreliable. The bank circles like crows. If we go bankrupt, the tower is lost. But — survive 24 months and you'll prove yourself.", tone: "gold" },
  { ...NARRATOR, text: "💴 Goal: Reach month 24 with a positive net worth. 💀 Ruin: Cash below -$3,000 with loan over $6,000.", tone: "gold" },
];

const CHAPTERS: { month: number; lines: NonNullable<Dialog>[] }[] = [
  { month: 3, lines: [
    { ...YUKI, text: "Chapter 1: The First Storm. Three months in. The neighborhood is starting to notice us, manager-san.", tone: "info" },
  ]},
  { month: 6, lines: [
    { ...YUKI, text: "Chapter 2: Half a Year. We survived the spring. But summer brings broken AC units and tempers...", tone: "info" },
  ]},
  { month: 12, lines: [
    { ...YUKI, text: "Chapter 3: One Year. You did it — a full year! Grandfather would be proud. But the real test is yet to come.", tone: "gold" },
  ]},
  { month: 18, lines: [
    { ...YUKI, text: "Chapter 4: The Long Winter. Heating bills double. Watch the cash, manager-san.", tone: "bad" },
  ]},
  { month: 24, lines: [
    { ...YUKI, text: "🌸 Final Chapter. You did it. Sakura Heights is YOURS — truly yours. Thank you, manager-san.", tone: "gold" },
  ]},
];

const REMIND_LINES_GOOD = [
  "ごめんなさい! Here's the rent, manager-san!",
  "Ah— sorry! I lost track of the date.",
  "You're too kind. Take it, please.",
];
const REMIND_LINES_BAD = [
  "Tch. I'll pay when I pay.",
  "I'm BUSY. Stop knocking!",
  "...maybe next week. Maybe.",
];
const EVICT_LINES = [
  "You'll regret this! I'll tell EVERYONE!",
  "...I have nowhere else to go...",
  "Fine. Take your tower. It's cursed anyway.",
];

// ---------- Reducer ----------
type Action =
  | { type: "HYDRATE" }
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
  | { type: "DIALOG"; dialog: Dialog }
  | { type: "CLOSE_DIALOG" }
  | { type: "RESET" };

const log = (s: State, text: string, tone: LogEntry["tone"] = "info"): LogEntry[] =>
  [{ id: UID++, month: s.month, text, tone }, ...s.log].slice(0, 60);

function expenses(s: State) {
  let { cleaning, water, electricity, maintenance } = s.baseExpense;
  if (s.upgrades.find((u) => u.id === "solar")?.owned) electricity *= 0.5;
  if (s.upgrades.find((u) => u.id === "filter")?.owned) water *= 0.6;
  return { cleaning, water, electricity, maintenance, total: cleaning + water + electricity + maintenance };
}

function reducer(s: State, a: Action): State {
  if (s.gameOver && a.type !== "RESET") return s;
  switch (a.type) {
    case "HYDRATE": {
      if (s.hydrated) return s;
      // Randomize tenants on the client only — keeps SSR/CSR markup matching.
      const tenants = s.tenants.map((t) => ({
        ...t,
        name: pick(NAMES),
        avatar: pick(AVATARS),
        archetype: pick(ARCHETYPES),
        happiness: ri(50, 85),
        reliability: rand(0.55, 0.85),
      }));
      return { ...s, tenants, hydrated: true, dialog: INTRO_DIALOG[0], chapter: 0 };
    }
    case "ADVANCE": {
      let cash = s.cash;
      let rep = s.reputation;
      let entries: LogEntry[] = s.log;
      let collected = 0;
      let newLate = 0;

      const tenants: Tenant[] = s.tenants.map((t) => {
        if (t.status === "vacant" || t.status === "evicting") return t;
        // Harder: smaller reputation bonus, baseline reliability dragged down
        const willPay = Math.random() < (t.reliability * (0.55 + s.reputation / 320));
        if (willPay) {
          collected += t.rent;
          return { ...t, status: "paid", monthsLate: 0, happiness: Math.min(100, t.happiness + 1) };
        } else {
          newLate++;
          const monthsLate = t.monthsLate + 1;
          const status: FlatStatus = monthsLate >= 2 ? "late" : "due";
          return { ...t, status, monthsLate, happiness: Math.max(0, t.happiness - 3) };
        }
      });

      cash += collected;
      const exp = expenses(s);
      cash -= exp.total;

      // Seasonal surcharge — heating/cooling
      const seasonMonth = ((s.month - 1) % 12) + 1;
      let seasonCost = 0;
      if (seasonMonth === 1 || seasonMonth === 2 || seasonMonth === 12) seasonCost = ri(400, 800); // winter heating
      else if (seasonMonth === 7 || seasonMonth === 8) seasonCost = ri(300, 650); // summer AC
      if (seasonCost) cash -= seasonCost;

      // Random event — harsher
      let eventText: string | null = null;
      let eventTone: LogEntry["tone"] = "info";
      const roll = Math.random();
      if (roll < 0.22) {
        const cost = ri(900, 2400);
        if (s.insurance) {
          eventText = `🚿 Burst pipe! Insurance covered ${fmt(cost)}.`;
          eventTone = "good";
        } else {
          cash -= cost;
          eventText = `🚿 Burst pipe! Emergency repair cost ${fmt(cost)}.`;
          eventTone = "bad";
        }
      } else if (roll < 0.30) {
        const bonus = ri(300, 900);
        cash += bonus;
        eventText = `📈 Property values rising! Bonus appraisal: ${fmt(bonus)}.`;
        eventTone = "gold";
      } else if (roll < 0.40) {
        rep = Math.max(0, rep - 7);
        eventText = `📰 Noise complaint filed with the ward office. Reputation -7.`;
        eventTone = "bad";
      } else if (roll < 0.46) {
        rep = Math.min(100, rep + 4);
        eventText = `🌟 Glowing online review. Reputation +4.`;
        eventTone = "good";
      } else if (roll < 0.54) {
        const cost = ri(600, 1500);
        if (s.insurance) {
          eventText = `⚡ Elevator broke! Insurance covered ${fmt(cost)}.`;
          eventTone = "good";
        } else {
          cash -= cost;
          eventText = `⚡ Elevator broke! Repair cost ${fmt(cost)}.`;
          eventTone = "bad";
        }
      } else if (roll < 0.60) {
        // Tax / inspection
        const cost = ri(500, 1100);
        cash -= cost;
        eventText = `🏛️ City inspection fee: ${fmt(cost)}.`;
        eventTone = "bad";
      }

      const bankInterest = s.bank * 0.003; // savings nerfed
      const loanInterest = s.loan * 0.04;  // loans punishing
      cash -= loanInterest;

      rep = Math.max(0, Math.min(100, rep - newLate * 0.8));

      entries = log({ ...s, log: entries }, `Month ${s.month}: collected ${fmt(collected)}, expenses ${fmt(exp.total + seasonCost)}.`, "info");
      if (seasonCost) entries = log({ ...s, log: entries }, `🌡️ Seasonal surcharge: ${fmt(seasonCost)}.`, "bad");
      if (loanInterest > 0) entries = log({ ...s, log: entries }, `Loan interest: ${fmt(loanInterest)} (4%/mo).`, "bad");
      if (bankInterest > 0) entries = log({ ...s, log: entries }, `Savings interest: ${fmt(bankInterest)}.`, "good");
      if (eventText) entries = log({ ...s, log: entries }, eventText, eventTone);

      const newMonth = s.month + 1;
      const gameOver = cash < -3000 && s.loan > 6000;
      const victory = !gameOver && newMonth > 24;
      if (gameOver) entries = log({ ...s, log: entries }, `💀 The bank seized Sakura Heights. Game over.`, "bad");
      if (victory) entries = log({ ...s, log: entries }, `🌸 You proved yourself. The tower is yours.`, "gold");

      // Chapter dialog trigger
      let dialog: Dialog = s.dialog;
      let chapter = s.chapter;
      const chap = CHAPTERS.find((c) => c.month === newMonth);
      if (chap && !dialog) {
        dialog = chap.lines[0];
        chapter = newMonth;
      }

      return {
        ...s,
        cash,
        bank: s.bank + bankInterest,
        reputation: rep,
        month: newMonth,
        tenants,
        log: entries,
        gameOver,
        victory,
        dialog,
        chapter,
      };
    }
    case "REMIND": {
      const target = s.tenants.find((t) => t.id === a.id);
      if (!target || (target.status !== "due" && target.status !== "late")) return s;
      const success = Math.random() < 0.45; // harder
      const tenants: Tenant[] = s.tenants.map((t) => {
        if (t.id !== a.id) return t;
        return success
          ? { ...t, status: "paid" as FlatStatus, monthsLate: 0 }
          : { ...t, happiness: Math.max(0, t.happiness - 7) };
      });
      const cash = success ? s.cash + target.rent : s.cash;
      const line = success ? pick(REMIND_LINES_GOOD) : pick(REMIND_LINES_BAD);
      return {
        ...s,
        cash,
        tenants,
        dialog: { speaker: target.name, avatar: target.avatar, text: line, tone: success ? "good" : "bad" },
        log: log(s, success ? `📞 ${target.name} paid after a reminder.` : `📞 ${target.name} ignored the reminder.`, success ? "good" : "bad"),
      };
    }
    case "EVICT": {
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t) return s;
      const cost = 1200; // harder
      const tenants = s.tenants.map((x) => (x.id === a.id ? { ...x, status: "vacant" as FlatStatus, name: "—", monthsLate: 0 } : x));
      return {
        ...s,
        cash: s.cash - cost,
        reputation: Math.max(0, s.reputation - 10),
        tenants,
        dialog: { speaker: t.name, avatar: t.avatar, text: pick(EVICT_LINES), tone: "bad" },
        log: log(s, `⚖️ Evicted ${t.name} (legal cost ${fmt(cost)}). Unit vacant. Reputation -10.`, "bad"),
      };
    }
    case "REPAIR": {
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t || t.status !== "vacant") return s;
      const rentBoost = s.upgrades.find((u) => u.id === "lobby")?.owned ? 1.15 : 1;
      const fresh = newTenant(t.floor, t.unit);
      const newT = { ...fresh, id: t.id, rent: Math.round((700 + t.floor * 110) * rentBoost) };
      const tenants = s.tenants.map((x) => (x.id === a.id ? newT : x));
      return {
        ...s,
        tenants,
        dialog: { speaker: newT.name, avatar: newT.avatar, text: `${newT.archetype}, just moved in. よろしく!`, tone: "good" },
        log: log(s, `🔑 New tenant: ${newT.name} the ${newT.archetype} (${fmt(newT.rent)}/mo).`, "good"),
      };
    }
    case "BUY": {
      const u = s.upgrades.find((x) => x.id === a.upgradeId);
      if (!u || u.owned || s.cash < u.cost) return s;
      let upgrades = s.upgrades.map((x) => (x.id === u.id ? { ...x, owned: true } : x));
      let tenants = s.tenants;
      if (u.effect === "happy+15") tenants = tenants.map((t) => ({ ...t, happiness: Math.min(100, t.happiness + 15) }));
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
      return { ...s, cash: s.cash + a.amount, loan: s.loan + a.amount, log: log(s, `💳 Took loan ${fmt(a.amount)} (4%/mo!).`, "bad") };
    }
    case "REPAY": {
      const amt = Math.min(a.amount, s.cash, s.loan);
      if (amt <= 0) return s;
      return { ...s, cash: s.cash - amt, loan: s.loan - amt, log: log(s, `💳 Repaid loan ${fmt(amt)}.`, "good") };
    }
    case "INSURE": {
      if (s.insurance || s.cash < 2200) return s;
      return { ...s, cash: s.cash - 2200, insurance: true, log: log(s, `🛡️ Insurance purchased — covers emergencies.`, "good") };
    }
    case "DIALOG":
      return { ...s, dialog: a.dialog };
    case "CLOSE_DIALOG":
      return { ...s, dialog: null };
    case "RESET":
      UID = 100;
      return { ...init, tenants: initialTenants(), log: [{ id: UID++, month: 0, text: "A new spring. A new chance.", tone: "info" }] };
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
  const [introIdx, setIntroIdx] = useState(0);
  const exp = useMemo(() => expenses(s), [s]);
  const occupied = s.tenants.filter((t) => t.status !== "vacant").length;
  const monthlyIncome = s.tenants.reduce((sum, t) => (t.status !== "vacant" ? sum + t.rent : sum), 0);
  const netCashflow = monthlyIncome - exp.total - s.loan * 0.04 + s.bank * 0.003;

  // Hydrate (randomize tenants & open intro) only on client
  useEffect(() => {
    dispatch({ type: "HYDRATE" });
  }, []);

  const [floater, setFloater] = useState<{ id: number; text: string; tone: string } | null>(null);
  const prevCash = useRef(s.cash);
  useEffect(() => {
    const delta = s.cash - prevCash.current;
    if (Math.abs(delta) > 1) {
      setFloater({ id: Date.now(), text: `${delta > 0 ? "+" : ""}${fmt(delta)}`, tone: delta > 0 ? "good" : "bad" });
    }
    prevCash.current = s.cash;
  }, [s.cash]);

  const advanceDialog = () => {
    // If we're inside the intro sequence
    if (s.dialog && introIdx < INTRO_DIALOG.length - 1 && INTRO_DIALOG.includes(s.dialog as any)) {
      const next = introIdx + 1;
      setIntroIdx(next);
      dispatch({ type: "DIALOG", dialog: INTRO_DIALOG[next] });
    } else {
      dispatch({ type: "CLOSE_DIALOG" });
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 pb-24 md:px-8">
      <SakuraBG />
      {/* Header */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-primary to-accent text-primary-foreground font-bold">桜</div>
            <div>
              <h1 className="text-2xl font-bold gold-text leading-none">Sakura Heights</h1>
              <p className="text-xs text-muted-foreground">A building management visual novel</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-full glass px-3 py-1.5 text-xs tabular">Month <span className="font-bold text-primary">{s.month}</span> / 24</div>
          <button
            onClick={() => dispatch({ type: "ADVANCE" })}
            disabled={s.gameOver || s.victory || !!s.dialog}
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
        <Stat label="Loan (4%/mo)" value={fmt(s.loan)} accent={s.loan > 0 ? "text-destructive" : ""} />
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
            <h3 className="text-sm font-semibold gold-text">🦊 Yuki's Tip</h3>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              {s.cash < 1500
                ? "Manager-san... cash is dangerously low. A loan might save us, but the 4% interest will haunt you."
                : s.loan > 5000
                ? "The loan is getting heavy. Repay as soon as you can — interest compounds every month."
                : !s.insurance
                ? "We should buy insurance soon. One burst pipe could ruin us."
                : "We're stable. Park surplus in savings and consider an upgrade."}
            </p>
          </div>
        </aside>
      </div>

      {/* Visual novel dialog */}
      {s.dialog && <DialogBox d={s.dialog} onNext={advanceDialog} />}

      {(s.gameOver || s.victory) && (
        <EndScreen
          onReset={() => { setIntroIdx(0); dispatch({ type: "RESET" }); }}
          months={s.month}
          victory={s.victory}
        />
      )}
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

// ---------- Dialog Box ----------
function DialogBox({ d, onNext }: { d: NonNullable<Dialog>; onNext: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 p-4 pb-6 pointer-events-none">
      <div className="mx-auto max-w-3xl pointer-events-auto">
        <div className="glass rounded-2xl border-2 border-primary/40 p-5 shadow-2xl backdrop-blur-xl bg-card/80">
          <div className="flex items-start gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary/30 to-accent/30 text-4xl border border-primary/30">
              {d.avatar}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold uppercase tracking-widest gold-text">{d.speaker}</div>
              <p className="mt-1 text-sm leading-relaxed">{d.text}</p>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              onClick={onNext}
              className="rounded-md bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              ▶ Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Sakura petals BG ----------
function SakuraBG() {
  // Deterministic positions to avoid hydration mismatch
  const petals = Array.from({ length: 14 }, (_, i) => ({
    left: (i * 7.3) % 100,
    delay: (i * 0.7) % 8,
    duration: 9 + (i % 5),
    size: 10 + (i % 4) * 4,
  }));
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {petals.map((p, i) => (
        <div
          key={i}
          className="absolute top-[-20px] animate-petal"
          style={{
            left: `${p.left}%`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            fontSize: `${p.size}px`,
          }}
        >
          🌸
        </div>
      ))}
    </div>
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
            <span className="text-xs text-muted-foreground tabular">Base rent {fmt(700 + floor * 110)}</span>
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
    <div className="rounded-lg border border-border bg-card/50 p-4 transition hover:border-primary/40">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-primary/20 to-accent/20 text-2xl border border-border">
            {t.status === "vacant" ? "🚪" : t.avatar}
          </div>
          <div className="min-w-0">
            <div className="font-semibold truncate">{t.status === "vacant" ? "Vacant Unit" : t.name}</div>
            <div className="text-xs text-muted-foreground truncate">
              {t.status === "vacant" ? `Apt ${t.floor}${t.unit}` : `${t.archetype} · Apt ${t.floor}${t.unit}`}
            </div>
            <div className="text-[11px] text-muted-foreground tabular">{fmt(t.rent)}/mo</div>
          </div>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${statusColor[t.status]}`}>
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
            ⚖️ Evict ($1,200)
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
      <Panel title="🏦 Savings" sub="Earns 0.3% / month">
        <div className="text-3xl font-bold cash-text tabular">{fmt(s.bank)}</div>
        <NumberRow value={dep} setValue={setDep} max={s.cash} label="Deposit" />
        <button onClick={() => dispatch({ type: "DEPOSIT", amount: dep })} className="w-full rounded-md bg-accent px-3 py-2 text-sm font-bold text-accent-foreground">Deposit</button>
        <NumberRow value={wd} setValue={setWd} max={s.bank} label="Withdraw" />
        <button onClick={() => dispatch({ type: "WITHDRAW", amount: wd })} className="w-full rounded-md bg-secondary px-3 py-2 text-sm font-medium">Withdraw</button>
      </Panel>

      <Panel title="💳 Loans" sub="4% / month interest — handle with care">
        <div className="text-3xl font-bold tabular text-destructive">{fmt(s.loan)}</div>
        <NumberRow value={borrow} setValue={setBorrow} max={20000} label="Borrow" />
        <button onClick={() => dispatch({ type: "BORROW", amount: borrow })} className="w-full rounded-md bg-destructive/80 px-3 py-2 text-sm font-bold text-destructive-foreground">Take Loan</button>
        <NumberRow value={repay} setValue={setRepay} max={Math.min(s.cash, s.loan)} label="Repay" />
        <button onClick={() => dispatch({ type: "REPAY", amount: repay })} className="w-full rounded-md bg-secondary px-3 py-2 text-sm font-medium">Repay</button>
      </Panel>

      <Panel title="🛡️ Insurance" sub="One-time $2,200 — covers emergencies forever">
        <button
          onClick={() => dispatch({ type: "INSURE" })}
          disabled={s.insurance || s.cash < 2200}
          className="w-full rounded-md bg-primary px-3 py-3 text-sm font-bold text-primary-foreground disabled:opacity-40"
        >
          {s.insurance ? "✅ Already Insured" : "Buy Insurance — $2,200"}
        </button>
        <p className="text-xs text-muted-foreground">Burst pipes, broken elevators, fires. Without coverage, one bad month sinks you.</p>
      </Panel>

      <Panel title="📊 Risk Profile" sub="Where you stand right now">
        <ul className="space-y-2 text-sm">
          <Row label="Liquid runway" v={`${Math.max(0, Math.floor(s.cash / Math.max(1, expenses(s).total)))} months`} />
          <Row label="Debt-to-cash" v={s.cash > 0 ? `${(s.loan / s.cash).toFixed(2)}x` : "∞"} />
          <Row label="Vacancy" v={`${s.tenants.filter(t=>t.status==="vacant").length} units`} />
          <Row label="Months to victory" v={`${Math.max(0, 25 - s.month)}`} />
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

// ---------- End screen ----------
function EndScreen({ onReset, months, victory }: { onReset: () => void; months: number; victory: boolean }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 backdrop-blur-sm p-4">
      <div className="glass max-w-md rounded-2xl p-8 text-center border-2 border-primary/40">
        <div className="text-6xl mb-3">{victory ? "🌸" : "💀"}</div>
        <h2 className="text-3xl font-bold gold-text">{victory ? "True Ending" : "Bad Ending"}</h2>
        <p className="mt-2 text-muted-foreground">
          {victory
            ? `You ran Sakura Heights for ${months - 1} months and saved your grandfather's tower.`
            : `Sakura Heights fell after ${months} months. Yuki bows deeply: "I'm sorry, manager-san..."`}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">
          {victory ? "Try again on a harder run, or expand to 5 floors next time." : "Lessons: keep cash buffer, insure early, don't over-borrow."}
        </p>
        <button onClick={onReset} className="mt-6 rounded-lg bg-primary px-6 py-3 font-bold text-primary-foreground">Play Again</button>
      </div>
    </div>
  );
}
