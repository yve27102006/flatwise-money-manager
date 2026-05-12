import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";

export const Route = createFileRoute("/")({
  component: Game,
});

// ---------- Types ----------
type FlatStatus = "paid" | "due" | "late" | "vacant";
type Tenant = {
  id: number;
  name: string;
  avatar: string;
  archetype: string;
  floor: number;
  unit: string;
  rent: number;
  status: FlatStatus;
  monthsLate: number;
  happiness: number;
  reliability: number;
};

type LogEntry = { id: number; month: number; text: string; tone: "good" | "bad" | "info" | "gold" };

type Upgrade = { id: string; name: string; desc: string; cost: number; owned: boolean; effect: string };

type FD = { id: number; principal: number; matureMonth: number; rate: number };
type Bond = { id: number; principal: number; matureMonth: number };

type Dialog = { speaker: string; avatar: string; text: string; tone?: "good" | "bad" | "info" | "gold" } | null;

type Settings = { sound: boolean; gfx: "low" | "high"; user: string | null };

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
  fds: FD[];
  bonds: Bond[];
  pendingExpenseMod: number; // applied next ADVANCE (e.g. from quiz win)
};

// ---------- Helpers ----------
const NAMES = ["Yuki","Hiro","Sakura","Akira","Rei","Kenji","Mika","Daichi","Hana","Sora","Kaito","Aoi","Ren","Yui","Haru","Ichika"];
const ARCHETYPES = ["Shy Artist","Ramen Chef","Salaryman","Idol Trainee","Gamer","Coffee Owner","Med Student","Game Dev"];
const AVATARS = ["🦊","🐱","🐰","🐼","🦝","🐧","🐺","🦄","🐸","🐯","🦁","🐹"];

const rand = (a: number, b: number) => Math.random() * (b - a) + a;
const ri = (a: number, b: number) => Math.floor(rand(a, b + 1));
const fmt = (n: number) => `$${Math.round(n).toLocaleString()}`;
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

let UID = 1;

const seedTenant = (id: number, floor: number, unit: string): Tenant => ({
  id, name: NAMES[id % NAMES.length], avatar: AVATARS[id % AVATARS.length],
  archetype: ARCHETYPES[id % ARCHETYPES.length],
  floor, unit, rent: 600 + floor * 110, status: "due", monthsLate: 0, happiness: 70, reliability: 0.75,
});

const initialTenants = (): Tenant[] => {
  const t: Tenant[] = [];
  let id = 1;
  for (let f = 4; f >= 1; f--) for (const u of ["A","B","C"]) t.push(seedTenant(id++, f, u));
  UID = id;
  return t;
};

const newTenant = (floor: number, unit: string): Tenant => {
  const id = UID++;
  return {
    id, name: pick(NAMES), avatar: pick(AVATARS), archetype: pick(ARCHETYPES),
    floor, unit, rent: 600 + floor * 110, status: "due", monthsLate: 0,
    happiness: ri(50, 85), reliability: rand(0.55, 0.88),
  };
};

const INITIAL_UPGRADES: Upgrade[] = [
  { id: "solar", name: "☀️ Solar Panels", desc: "Cuts electricity 50%", cost: 5500, owned: false, effect: "elec-50" },
  { id: "filter", name: "💧 Water Recycler", desc: "Cuts water 40%", cost: 3800, owned: false, effect: "water-40" },
  { id: "garden", name: "🌸 Sakura Courtyard", desc: "+15 happiness all", cost: 6500, owned: false, effect: "happy+15" },
  { id: "smart", name: "🔐 Smart Locks", desc: "+8% reliability", cost: 3200, owned: false, effect: "rel+" },
  { id: "lobby", name: "🏯 Marble Lobby", desc: "+15% rent on signing", cost: 8500, owned: false, effect: "rent+" },
];

const init: State = {
  cash: 2800, bank: 0, loan: 0, reputation: 60, month: 1,
  tenants: initialTenants(), upgrades: INITIAL_UPGRADES,
  baseExpense: { cleaning: 500, water: 750, electricity: 1100, maintenance: 500 },
  log: [{ id: UID++, month: 0, text: "Sakura Heights — your grandfather's tower. Survive 24 months.", tone: "info" }],
  gameOver: false, victory: false, insurance: false, hydrated: false, dialog: null,
  fds: [], bonds: [], pendingExpenseMod: 0,
};

const REMIND_GOOD = ["ごめんなさい! Here's the rent.", "Sorry— take it!", "You're too kind."];
const REMIND_BAD = ["Tch. Later.", "I'm BUSY.", "...maybe next week."];
const COLLECT_GOOD = ["どうぞ! Rent is here.", "Right on time, manager-san.", "Thank you for the upkeep!"];
const COLLECT_DUE = ["Hmm... I forgot. Here.", "Ah— sorry I'm late!", "Take it. Don't tell anyone."];

// ---------- Reducer ----------
type Action =
  | { type: "HYDRATE" }
  | { type: "ADVANCE" }
  | { type: "COLLECT"; id: number }
  | { type: "REMIND"; id: number }
  | { type: "EVICT"; id: number }
  | { type: "SIGN"; id: number }
  | { type: "BUY"; upgradeId: string }
  | { type: "DEPOSIT"; amount: number }
  | { type: "WITHDRAW"; amount: number }
  | { type: "BORROW"; amount: number }
  | { type: "REPAY"; amount: number }
  | { type: "INSURE" }
  | { type: "OPEN_FD"; amount: number }
  | { type: "BUY_BOND"; amount: number }
  | { type: "DIALOG"; dialog: Dialog }
  | { type: "CLOSE_DIALOG" }
  | { type: "QUIZ_BONUS"; mod: number; text: string; tone: LogEntry["tone"] }
  | { type: "RESET" };

const log = (s: State, text: string, tone: LogEntry["tone"] = "info"): LogEntry[] =>
  [{ id: UID++, month: s.month, text, tone }, ...s.log].slice(0, 80);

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
      const tenants = s.tenants.map((t) => ({
        ...t, name: pick(NAMES), avatar: pick(AVATARS), archetype: pick(ARCHETYPES),
        happiness: ri(50, 85), reliability: rand(0.55, 0.85),
      }));
      return { ...s, tenants, hydrated: true };
    }
    case "ADVANCE": {
      let cash = s.cash;
      let rep = s.reputation;
      let entries = s.log;
      let newLate = 0;
      // Anyone who didn't pay this month becomes late
      const tenants: Tenant[] = s.tenants.map((t) => {
        if (t.status === "vacant") return t;
        if (t.status === "paid") {
          // roll for next month's willingness
          const willPay = Math.random() < (t.reliability * (0.55 + s.reputation / 320));
          return willPay
            ? { ...t, status: "due", monthsLate: 0 }
            : { ...t, status: "due", monthsLate: 0, happiness: Math.max(0, t.happiness - 1) };
        }
        // still due/late from before — escalate
        newLate++;
        const monthsLate = t.monthsLate + 1;
        return { ...t, status: monthsLate >= 2 ? "late" : "due", monthsLate, happiness: Math.max(0, t.happiness - 4) };
      });

      const exp = expenses(s);
      const expMod = s.pendingExpenseMod;
      cash -= Math.max(0, exp.total + expMod);

      const seasonMonth = ((s.month - 1) % 12) + 1;
      let seasonCost = 0;
      if (seasonMonth <= 2 || seasonMonth === 12) seasonCost = ri(400, 800);
      else if (seasonMonth === 7 || seasonMonth === 8) seasonCost = ri(300, 650);
      if (seasonCost) cash -= seasonCost;

      let eventText: string | null = null;
      let eventTone: LogEntry["tone"] = "info";
      const roll = Math.random();
      if (roll < 0.20) {
        const cost = ri(900, 2400);
        if (s.insurance) { eventText = `🚿 Burst pipe! Insurance covered ${fmt(cost)}.`; eventTone = "good"; }
        else { cash -= cost; eventText = `🚿 Burst pipe! Repair ${fmt(cost)}.`; eventTone = "bad"; }
      } else if (roll < 0.28) { const b = ri(300, 900); cash += b; eventText = `📈 Bonus appraisal: ${fmt(b)}.`; eventTone = "gold"; }
      else if (roll < 0.38) { rep = Math.max(0, rep - 7); eventText = `📰 Noise complaint. Rep -7.`; eventTone = "bad"; }
      else if (roll < 0.50) {
        const cost = ri(600, 1500);
        if (s.insurance) { eventText = `⚡ Elevator broke! Insurance paid ${fmt(cost)}.`; eventTone = "good"; }
        else { cash -= cost; eventText = `⚡ Elevator! ${fmt(cost)}.`; eventTone = "bad"; }
      }

      const bankInterest = s.bank * 0.003;
      const loanInterest = s.loan * 0.04;
      cash -= loanInterest;
      rep = Math.max(0, Math.min(100, rep - newLate * 0.8));

      // FDs maturing
      const matFds: FD[] = [];
      const remainFds = s.fds.filter((f) => {
        if (s.month + 1 >= f.matureMonth) { matFds.push(f); return false; }
        return true;
      });
      let fdPayout = 0;
      for (const f of matFds) fdPayout += f.principal * (1 + f.rate);
      cash += fdPayout;

      // Bonds maturing
      const matBonds: Bond[] = [];
      const remainBonds = s.bonds.filter((b) => {
        if (s.month + 1 >= b.matureMonth) { matBonds.push(b); return false; }
        return true;
      });
      let bondPayout = 0;
      for (const b of matBonds) bondPayout += b.principal * rand(0.85, 1.45);
      cash += bondPayout;

      entries = log({ ...s, log: entries }, `Month ${s.month} closed. Bills ${fmt(exp.total + expMod + seasonCost)}.`, "info");
      if (expMod < 0) entries = log({ ...s, log: entries }, `🧠 Quiz bonus reduced bills by ${fmt(-expMod)}.`, "good");
      if (expMod > 0) entries = log({ ...s, log: entries }, `❌ Quiz penalty added ${fmt(expMod)}.`, "bad");
      if (seasonCost) entries = log({ ...s, log: entries }, `🌡️ Seasonal surcharge: ${fmt(seasonCost)}.`, "bad");
      if (loanInterest > 0) entries = log({ ...s, log: entries }, `Loan interest: ${fmt(loanInterest)}.`, "bad");
      if (bankInterest > 0) entries = log({ ...s, log: entries }, `Savings interest: ${fmt(bankInterest)}.`, "good");
      if (fdPayout > 0) entries = log({ ...s, log: entries }, `🏦 FD matured: ${fmt(fdPayout)}.`, "gold");
      if (bondPayout > 0) entries = log({ ...s, log: entries }, `📜 Bond matured: ${fmt(bondPayout)}.`, "gold");
      if (eventText) entries = log({ ...s, log: entries }, eventText, eventTone);

      const newMonth = s.month + 1;
      const gameOver = cash < -3000 && s.loan > 6000;
      const victory = !gameOver && newMonth > 24;
      if (gameOver) entries = log({ ...s, log: entries }, `💀 The bank seized Sakura Heights.`, "bad");
      if (victory) entries = log({ ...s, log: entries }, `🌸 You proved yourself.`, "gold");

      return {
        ...s, cash, bank: s.bank + bankInterest, reputation: rep, month: newMonth, tenants,
        log: entries, gameOver, victory, fds: remainFds, bonds: remainBonds, pendingExpenseMod: 0,
      };
    }
    case "COLLECT": {
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t || t.status === "paid" || t.status === "vacant") return s;
      const lines = t.status === "due" ? COLLECT_GOOD : COLLECT_DUE;
      return {
        ...s,
        cash: s.cash + t.rent,
        tenants: s.tenants.map((x) => x.id === t.id ? { ...x, status: "paid" as FlatStatus, monthsLate: 0, happiness: Math.min(100, x.happiness + 2) } : x),
        dialog: { speaker: t.name, avatar: t.avatar, text: `${pick(lines)} (+${fmt(t.rent)})`, tone: "good" },
        log: log(s, `💴 Collected ${fmt(t.rent)} from ${t.name}.`, "good"),
      };
    }
    case "REMIND": {
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t || (t.status !== "due" && t.status !== "late")) return s;
      const ok = Math.random() < 0.45;
      if (ok) {
        return {
          ...s, cash: s.cash + t.rent,
          tenants: s.tenants.map((x) => x.id === t.id ? { ...x, status: "paid" as FlatStatus, monthsLate: 0 } : x),
          dialog: { speaker: t.name, avatar: t.avatar, text: pick(REMIND_GOOD), tone: "good" },
          log: log(s, `📞 ${t.name} paid after a reminder.`, "good"),
        };
      }
      return {
        ...s,
        tenants: s.tenants.map((x) => x.id === t.id ? { ...x, happiness: Math.max(0, x.happiness - 7) } : x),
        dialog: { speaker: t.name, avatar: t.avatar, text: pick(REMIND_BAD), tone: "bad" },
        log: log(s, `📞 ${t.name} ignored you.`, "bad"),
      };
    }
    case "EVICT": {
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t) return s;
      return {
        ...s, cash: s.cash - 1200, reputation: Math.max(0, s.reputation - 10),
        tenants: s.tenants.map((x) => x.id === t.id ? { ...x, status: "vacant" as FlatStatus, name: "—", monthsLate: 0 } : x),
        dialog: { speaker: t.name, avatar: t.avatar, text: "...you'll regret this.", tone: "bad" },
        log: log(s, `⚖️ Evicted ${t.name}. -$1,200, -10 rep.`, "bad"),
      };
    }
    case "SIGN": {
      const t = s.tenants.find((x) => x.id === a.id);
      if (!t || t.status !== "vacant") return s;
      const boost = s.upgrades.find((u) => u.id === "lobby")?.owned ? 1.15 : 1;
      const fresh = newTenant(t.floor, t.unit);
      const nt = { ...fresh, id: t.id, rent: Math.round((600 + t.floor * 110) * boost) };
      return {
        ...s,
        tenants: s.tenants.map((x) => x.id === t.id ? nt : x),
        dialog: { speaker: nt.name, avatar: nt.avatar, text: `${nt.archetype}, よろしく!`, tone: "good" },
        log: log(s, `🔑 Signed ${nt.name} (${fmt(nt.rent)}/mo).`, "good"),
      };
    }
    case "BUY": {
      const u = s.upgrades.find((x) => x.id === a.upgradeId);
      if (!u || u.owned || s.cash < u.cost) return s;
      let upgrades = s.upgrades.map((x) => x.id === u.id ? { ...x, owned: true } : x);
      let tenants = s.tenants;
      if (u.effect === "happy+15") tenants = tenants.map((t) => ({ ...t, happiness: Math.min(100, t.happiness + 15) }));
      if (u.effect === "rel+") tenants = tenants.map((t) => ({ ...t, reliability: Math.min(0.99, t.reliability + 0.08) }));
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
      return { ...s, cash: s.cash + a.amount, loan: s.loan + a.amount, log: log(s, `💳 Loan +${fmt(a.amount)} (4%/mo).`, "bad") };
    }
    case "REPAY": {
      const amt = Math.min(a.amount, s.cash, s.loan);
      if (amt <= 0) return s;
      return { ...s, cash: s.cash - amt, loan: s.loan - amt, log: log(s, `💳 Repaid ${fmt(amt)}.`, "good") };
    }
    case "INSURE": {
      if (s.insurance || s.cash < 2200) return s;
      return { ...s, cash: s.cash - 2200, insurance: true, log: log(s, `🛡️ Insurance acquired.`, "good") };
    }
    case "OPEN_FD": {
      if (a.amount <= 0 || a.amount > s.cash) return s;
      const fd: FD = { id: UID++, principal: a.amount, matureMonth: s.month + 6, rate: 0.06 };
      return { ...s, cash: s.cash - a.amount, fds: [...s.fds, fd], log: log(s, `📥 FD ${fmt(a.amount)} locked 6mo @ 6%.`, "info") };
    }
    case "BUY_BOND": {
      if (a.amount <= 0 || a.amount > s.cash) return s;
      const b: Bond = { id: UID++, principal: a.amount, matureMonth: s.month + 3 };
      return { ...s, cash: s.cash - a.amount, bonds: [...s.bonds, b], log: log(s, `📜 Bond ${fmt(a.amount)} (3mo, risky).`, "info") };
    }
    case "QUIZ_BONUS":
      return { ...s, pendingExpenseMod: a.mod, log: log(s, a.text, a.tone) };
    case "DIALOG": return { ...s, dialog: a.dialog };
    case "CLOSE_DIALOG": return { ...s, dialog: null };
    case "RESET":
      UID = 100;
      return { ...init, tenants: initialTenants(), log: [{ id: UID++, month: 0, text: "A new spring.", tone: "info" }] };
  }
}

// ============= UI =============

function Game() {
  const [s, dispatch] = useReducer(reducer, init);
  const [tab, setTab] = useState<"bank" | "home" | "shop">("home");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>({ sound: true, gfx: "high", user: null });

  useEffect(() => { dispatch({ type: "HYDRATE" }); }, []);

  const exp = useMemo(() => expenses(s), [s]);
  const occupied = s.tenants.filter((t) => t.status !== "vacant").length;

  const [floater, setFloater] = useState<{ id: number; text: string; tone: string } | null>(null);
  const prevCash = useRef(s.cash);
  useEffect(() => {
    const d = s.cash - prevCash.current;
    if (Math.abs(d) > 1) setFloater({ id: Date.now(), text: `${d > 0 ? "+" : ""}${fmt(d)}`, tone: d > 0 ? "good" : "bad" });
    prevCash.current = s.cash;
  }, [s.cash]);

  const onAdvance = () => setQuizOpen(true);

  return (
    <main className="min-h-screen w-full grid place-items-center p-4 md:p-8">
      {settings.gfx === "high" && <SakuraBG />}

      <div className="phone-frame">
        {/* Phone bezel top */}
        <div className="phone-bezel-top">
          <div className="phone-camera" />
          <div className="phone-speaker" />
        </div>

        {/* Phone screen */}
        <div className="phone-screen">
          {/* Top bar */}
          <header className="phone-topbar">
            <button
              onClick={() => setInfoOpen(true)}
              className="info-circle"
              aria-label="Info"
              title="Building info"
            >i</button>
            <div className="title-stack">
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Sakura Heights</div>
              <div className="text-sm font-bold gold-text leading-tight">Month {s.month} / 24 · {fmt(s.cash)}</div>
            </div>
            <button
              onClick={() => setSettingsOpen(true)}
              className="hamburger"
              aria-label="Settings"
            >
              <span /><span /><span />
            </button>
          </header>

          {/* Content area */}
          <div className="phone-content">
            {tab === "home" && (
              <HomeView s={s} exp={exp} dispatch={dispatch} onAdvance={onAdvance} occupied={occupied} floater={floater} />
            )}
            {tab === "bank" && <BankView s={s} dispatch={dispatch} />}
            {tab === "shop" && <ShopView s={s} dispatch={dispatch} onAdvance={onAdvance} />}
          </div>

          {/* Bottom nav */}
          <nav className="phone-bottomnav">
            <NavBtn active={tab === "bank"} onClick={() => setTab("bank")} icon="🏦" label="Bank" />
            <NavBtn active={tab === "home"} onClick={() => setTab("home")} icon="🏢" label="Home" big />
            <NavBtn active={tab === "shop"} onClick={() => setTab("shop")} icon="💎" label="Upgrade" />
          </nav>
        </div>

        {/* Phone bezel bottom */}
        <div className="phone-bezel-bottom">
          <div className="phone-home-indicator" />
        </div>
      </div>

      {/* Overlays — pinned to phone */}
      {s.dialog && <DialogBox d={s.dialog} onNext={() => dispatch({ type: "CLOSE_DIALOG" })} dispatch={dispatch} s={s} />}
      {settingsOpen && <SettingsPanel settings={settings} setSettings={setSettings} onClose={() => setSettingsOpen(false)} onReset={() => { dispatch({ type: "RESET" }); setSettingsOpen(false); }} />}
      {infoOpen && <InfoPanel s={s} exp={exp} onClose={() => setInfoOpen(false)} />}
      {quizOpen && (
        <QuizModal
          month={s.month}
          onSubmit={(correct) => {
            if (correct) dispatch({ type: "QUIZ_BONUS", mod: -Math.round(exp.total * 0.2), text: "🧩 Puzzle solved! Maintenance crew worked efficiently.", tone: "good" });
            else dispatch({ type: "QUIZ_BONUS", mod: 250, text: "🧩 Puzzle failed — botched maintenance cost extra.", tone: "bad" });
            setQuizOpen(false);
            setTimeout(() => dispatch({ type: "ADVANCE" }), 80);
          }}
          onClose={() => setQuizOpen(false)}
        />
      )}
      {(s.gameOver || s.victory) && (
        <EndScreen onReset={() => dispatch({ type: "RESET" })} months={s.month} victory={s.victory} />
      )}
    </main>
  );
}

// ---------- Home / Building ----------
function HomeView({
  s, exp, dispatch, onAdvance, occupied, floater,
}: {
  s: State; exp: ReturnType<typeof expenses>; dispatch: React.Dispatch<Action>;
  onAdvance: () => void; occupied: number; floater: { id: number; text: string; tone: string } | null;
}) {
  const floors = Array.from(new Set(s.tenants.map((t) => t.floor))).sort((a, b) => b - a);
  return (
    <div className="space-y-3">
      {/* Sky building */}
      <div className="sky-bg rounded-xl p-2 relative overflow-hidden">
        {floater && (
          <div key={floater.id} className={`floater ${floater.tone === "good" ? "text-accent" : "text-destructive"}`}>
            {floater.text}
          </div>
        )}
        <div className="building-roof" />
        <div className="space-y-1">
          {floors.map((floor) => (
            <div key={floor} className="floor-row">
              {s.tenants.filter((t) => t.floor === floor).map((t) => (
                <UnitCell key={t.id} t={t} dispatch={dispatch} />
              ))}
            </div>
          ))}
        </div>
        <div className="building-ground" />
        <div className="building-street" />
      </div>

      {/* Quick stats strip */}
      <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
        <Mini label="Cash" value={fmt(s.cash)} accent="cash-text" />
        <Mini label="Occupied" value={`${occupied}/${s.tenants.length}`} />
        <Mini label="Bills" value={fmt(exp.total)} />
      </div>

      <button
        onClick={onAdvance}
        disabled={s.gameOver || s.victory || !!s.dialog}
        className="pulse-glow w-full rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground shadow-lg disabled:opacity-40"
      >
        ▶ Do Monthly Work (puzzle)
      </button>

      <div className="rounded-xl border border-border bg-card/50 p-3">
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground mb-1">Tip · 🦊 Yuki</div>
        <p className="text-xs leading-relaxed">
          {s.cash < 1500 ? "Cash is low. Maybe a small loan — but 4%/mo bites."
            : s.loan > 5000 ? "That loan is heavy. Repay before interest snowballs."
            : !s.insurance ? "Buy insurance. One burst pipe could ruin us."
            : "We're stable. Park surplus in an FD — locked, safe, +6%."}
        </p>
      </div>
    </div>
  );
}

function Mini({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card/40 p-2">
      <div className="text-muted-foreground">{label}</div>
      <div className={`tabular text-xs font-bold ${accent ?? ""}`}>{value}</div>
    </div>
  );
}

function UnitCell({ t, dispatch }: { t: Tenant; dispatch: React.Dispatch<Action> }) {
  const cls =
    t.status === "vacant" ? "unit-vacant"
    : t.status === "late" ? "unit-late"
    : t.status === "due" ? "unit-due"
    : "unit-paid";
  return (
    <button
      onClick={() => {
        if (t.status === "vacant") {
          dispatch({ type: "DIALOG", dialog: { speaker: "Vacant", avatar: "🚪", text: `Apt ${t.floor}${t.unit} is empty. Sign a new tenant?`, tone: "info" } });
          // Stash sign action via dialog cta — handled in DialogBox using s.dialog match (simpler: open Sign immediately)
          setTimeout(() => dispatch({ type: "SIGN", id: t.id }), 600);
        } else {
          // Open chat: collect / remind / evict
          dispatch({ type: "DIALOG", dialog: {
            speaker: t.name, avatar: t.avatar,
            text: t.status === "paid"
              ? `${t.archetype}. Apt ${t.floor}${t.unit}. Rent already paid this month — happiness ${Math.round(t.happiness)}.`
              : t.status === "due"
              ? `${t.archetype}. Apt ${t.floor}${t.unit}. Rent ${fmt(t.rent)} due. Tap COLLECT.`
              : `${t.archetype}. Apt ${t.floor}${t.unit}. ${t.monthsLate} months LATE. Remind or evict.`,
            tone: t.status === "paid" ? "good" : t.status === "due" ? "info" : "bad",
          }});
          // attach action menu via global state — uses s.dialog meta is not extended; UnitCell relies on DialogBox buttons reading tenant id below
          (window as any).__activeTenantId = t.id;
        }
      }}
      className={`unit-cell ${cls}`}
      title={`${t.name} · ${t.status}`}
    >
      <span className="unit-emoji">{t.status === "vacant" ? "🚪" : t.avatar}</span>
      <span className="unit-window" />
    </button>
  );
}

// ---------- Bank ----------
function BankView({ s, dispatch }: { s: State; dispatch: React.Dispatch<Action> }) {
  const [dep, setDep] = useState(500);
  const [wd, setWd] = useState(300);
  const [borrow, setBorrow] = useState(1500);
  const [repay, setRepay] = useState(500);
  const [fdAmt, setFdAmt] = useState(800);
  const [bondAmt, setBondAmt] = useState(800);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
        <Mini label="Cash" value={fmt(s.cash)} accent="cash-text" />
        <Mini label="Savings" value={fmt(s.bank)} />
        <Mini label="Loan" value={fmt(s.loan)} accent={s.loan > 0 ? "text-destructive" : ""} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <BankCard title="Deposit" sub="Save cash">
          <NumRow value={dep} setValue={setDep} max={s.cash} />
          <button onClick={() => dispatch({ type: "DEPOSIT", amount: dep })} className="bk-btn bg-accent text-accent-foreground">Deposit</button>
        </BankCard>
        <BankCard title="Withdraw" sub="From savings">
          <NumRow value={wd} setValue={setWd} max={s.bank} />
          <button onClick={() => dispatch({ type: "WITHDRAW", amount: wd })} className="bk-btn bg-secondary">Withdraw</button>
        </BankCard>

        <BankCard title="Fixed Deposit" sub="6mo · +6%">
          <NumRow value={fdAmt} setValue={setFdAmt} max={s.cash} />
          <button onClick={() => dispatch({ type: "OPEN_FD", amount: fdAmt })} className="bk-btn bg-primary text-primary-foreground">Open FD</button>
          <div className="text-[9px] text-muted-foreground">Active: {s.fds.length}</div>
        </BankCard>
        <BankCard title="Govt Bond" sub="3mo · 0.85x–1.45x risk">
          <NumRow value={bondAmt} setValue={setBondAmt} max={s.cash} />
          <button onClick={() => dispatch({ type: "BUY_BOND", amount: bondAmt })} className="bk-btn bg-primary text-primary-foreground">Buy Bond</button>
          <div className="text-[9px] text-muted-foreground">Active: {s.bonds.length}</div>
        </BankCard>

        <BankCard title="Insurance" sub="$2,200 once">
          <button onClick={() => dispatch({ type: "INSURE" })} disabled={s.insurance || s.cash < 2200} className="bk-btn bg-primary text-primary-foreground disabled:opacity-40">
            {s.insurance ? "✅ Insured" : "Buy"}
          </button>
          <div className="text-[9px] text-muted-foreground">Covers pipes, elevator</div>
        </BankCard>
        <BankCard title="Loan" sub="4%/mo — risky">
          <NumRow value={borrow} setValue={setBorrow} max={20000} />
          <button onClick={() => dispatch({ type: "BORROW", amount: borrow })} className="bk-btn bg-destructive/80 text-destructive-foreground">Borrow</button>
          <NumRow value={repay} setValue={setRepay} max={Math.min(s.cash, s.loan)} />
          <button onClick={() => dispatch({ type: "REPAY", amount: repay })} className="bk-btn bg-secondary">Repay</button>
        </BankCard>
      </div>

      <div className="rounded-xl border border-border bg-card/50 p-3">
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground mb-2">Activity</div>
        <ul className="space-y-1 text-[11px] max-h-40 overflow-y-auto pr-1">
          {s.log.slice(0, 20).map((e) => (
            <li key={e.id} className="flex gap-2">
              <span className="w-8 shrink-0 tabular text-muted-foreground">M{e.month}</span>
              <span className={e.tone === "good" ? "text-accent" : e.tone === "bad" ? "text-destructive" : e.tone === "gold" ? "gold-text" : ""}>{e.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function BankCard({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-2.5 space-y-1.5">
      <div>
        <div className="text-xs font-bold">{title}</div>
        {sub && <div className="text-[9px] text-muted-foreground">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

function NumRow({ value, setValue, max }: { value: number; setValue: (n: number) => void; max: number }) {
  return (
    <input type="number" value={value}
      onChange={(e) => setValue(Math.max(0, Math.min(max, +e.target.value || 0)))}
      className="w-full rounded-md border border-border bg-input px-2 py-1 text-[11px] tabular outline-none focus:border-primary" />
  );
}

// ---------- Shop ----------
function ShopView({ s, dispatch, onAdvance }: { s: State; dispatch: React.Dispatch<Action>; onAdvance: () => void }) {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-primary/30 bg-card/60 p-3">
        <div className="text-xs font-bold gold-text">🧩 Monthly Work Puzzle</div>
        <p className="text-[11px] text-muted-foreground mt-1">Solve the maintenance puzzle to unlock the month with a bonus. Wrong answer = penalty.</p>
        <button onClick={onAdvance} disabled={s.gameOver || s.victory} className="mt-2 w-full rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-40">
          Open Puzzle & Advance
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {s.upgrades.map((u) => (
          <div key={u.id} className={`rounded-xl border border-border bg-card/60 p-2.5 ${u.owned ? "opacity-60" : ""}`}>
            <div className="text-xs font-bold">{u.name}</div>
            <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">{u.desc}</p>
            <div className="mt-1 text-[10px] tabular text-primary">{fmt(u.cost)}</div>
            <button onClick={() => dispatch({ type: "BUY", upgradeId: u.id })} disabled={u.owned || s.cash < u.cost}
              className="mt-1.5 w-full rounded-md bg-primary px-2 py-1 text-[11px] font-bold text-primary-foreground disabled:opacity-40">
              {u.owned ? "Owned ✓" : s.cash < u.cost ? "Need cash" : "Build"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Dialog (chat with tenant) ----------
function DialogBox({ d, onNext, dispatch, s }: { d: NonNullable<Dialog>; onNext: () => void; dispatch: React.Dispatch<Action>; s: State }) {
  const tenantId: number | undefined = typeof window !== "undefined" ? (window as any).__activeTenantId : undefined;
  const t = tenantId ? s.tenants.find((x) => x.id === tenantId) : undefined;
  return (
    <div className="phone-overlay">
      <div className="dialog-card">
        <div className="flex items-start gap-3">
          <div className="dialog-avatar">{d.avatar}</div>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-widest gold-text">{d.speaker}</div>
            <p className="mt-1 text-xs leading-relaxed">{d.text}</p>
          </div>
        </div>
        {t && t.status !== "vacant" && (t.status === "due" || t.status === "late" || t.status === "paid") && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(t.status === "due" || t.status === "late") && (
              <button onClick={() => dispatch({ type: "COLLECT", id: t.id })}
                className="rounded-md bg-accent px-3 py-1.5 text-[11px] font-bold text-accent-foreground">💴 Collect</button>
            )}
            {(t.status === "due" || t.status === "late") && (
              <button onClick={() => dispatch({ type: "REMIND", id: t.id })}
                className="rounded-md bg-secondary px-3 py-1.5 text-[11px] font-medium">📞 Remind</button>
            )}
            {t.status === "late" && t.monthsLate >= 2 && (
              <button onClick={() => dispatch({ type: "EVICT", id: t.id })}
                className="rounded-md bg-destructive/20 px-3 py-1.5 text-[11px] font-medium text-destructive">⚖️ Evict</button>
            )}
          </div>
        )}
        <div className="mt-3 flex justify-end">
          <button onClick={onNext} className="rounded-md bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground">Close</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Settings ----------
function SettingsPanel({ settings, setSettings, onClose, onReset }: { settings: Settings; setSettings: (s: Settings) => void; onClose: () => void; onReset: () => void }) {
  const [user, setUser] = useState(settings.user ?? "");
  return (
    <div className="phone-overlay" onClick={onClose}>
      <div className="dialog-card" onClick={(e) => e.stopPropagation()}>
        <div className="text-xs font-bold gold-text uppercase tracking-widest">Settings</div>
        <div className="mt-3 space-y-2 text-xs">
          <Row2 label="🔊 Sound">
            <Toggle on={settings.sound} onChange={(v) => setSettings({ ...settings, sound: v })} />
          </Row2>
          <Row2 label="🎨 Graphics">
            <button onClick={() => setSettings({ ...settings, gfx: settings.gfx === "high" ? "low" : "high" })}
              className="rounded-md bg-secondary px-2 py-1 text-[11px]">{settings.gfx}</button>
          </Row2>
          <Row2 label="👤 Login">
            <div className="flex gap-1">
              <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="name"
                className="w-20 rounded-md border border-border bg-input px-2 py-1 text-[11px]" />
              <button onClick={() => setSettings({ ...settings, user })} className="rounded-md bg-primary px-2 py-1 text-[11px] font-bold text-primary-foreground">Save</button>
            </div>
          </Row2>
          <div className="pt-2 border-t border-border" />
          <button onClick={onReset} className="w-full rounded-md bg-destructive/20 px-3 py-1.5 text-[11px] font-medium text-destructive">Restart Game</button>
        </div>
        <div className="mt-3 flex justify-end">
          <button onClick={onClose} className="rounded-md bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground">Done</button>
        </div>
      </div>
    </div>
  );
}

function Row2({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between"><span>{label}</span>{children}</div>;
}
function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!on)} className={`h-5 w-10 rounded-full p-0.5 transition ${on ? "bg-accent" : "bg-secondary"}`}>
      <div className={`h-4 w-4 rounded-full bg-background transition-transform ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

// ---------- Info ----------
function InfoPanel({ s, exp, onClose }: { s: State; exp: ReturnType<typeof expenses>; onClose: () => void }) {
  return (
    <div className="phone-overlay" onClick={onClose}>
      <div className="dialog-card" onClick={(e) => e.stopPropagation()}>
        <div className="text-xs font-bold gold-text uppercase tracking-widest">Building Info</div>
        <ul className="mt-2 space-y-1 text-[11px]">
          <li className="flex justify-between"><span>Reputation</span><span className="tabular">{Math.round(s.reputation)}/100</span></li>
          <li className="flex justify-between"><span>Cleaning</span><span className="tabular">{fmt(exp.cleaning)}</span></li>
          <li className="flex justify-between"><span>Water</span><span className="tabular">{fmt(exp.water)}</span></li>
          <li className="flex justify-between"><span>Electricity</span><span className="tabular">{fmt(exp.electricity)}</span></li>
          <li className="flex justify-between"><span>Maintenance</span><span className="tabular">{fmt(exp.maintenance)}</span></li>
          <li className="flex justify-between font-bold"><span>Total bills</span><span className="tabular">{fmt(exp.total)}</span></li>
          <li className="flex justify-between"><span>Insured</span><span>{s.insurance ? "✅" : "—"}</span></li>
          <li className="flex justify-between"><span>FDs</span><span>{s.fds.length}</span></li>
          <li className="flex justify-between"><span>Bonds</span><span>{s.bonds.length}</span></li>
        </ul>
        <div className="mt-3 flex justify-end">
          <button onClick={onClose} className="rounded-md bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground">Close</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Quiz ----------
function makePuzzle(month: number) {
  const kind = month % 3;
  if (kind === 0) {
    const a = ri(12, 48), b = ri(12, 48);
    return { q: `Maintenance crew needs ${a} + ${b} bolts. How many?`, ans: a + b };
  }
  if (kind === 1) {
    const a = ri(8, 24), b = ri(2, 9);
    return { q: `Water tank holds ${a} × ${b} L. Total?`, ans: a * b };
  }
  // sequence
  const start = ri(2, 7), step = ri(2, 5);
  const seq = [start, start + step, start + step * 2, start + step * 3];
  return { q: `Next in sequence: ${seq.slice(0, 3).join(", ")}, ?`, ans: seq[3] };
}

function QuizModal({ month, onSubmit, onClose }: { month: number; onSubmit: (correct: boolean) => void; onClose: () => void }) {
  const [puzzle] = useState(() => makePuzzle(month));
  const [val, setVal] = useState("");
  return (
    <div className="phone-overlay">
      <div className="dialog-card">
        <div className="text-xs font-bold gold-text uppercase tracking-widest">🧩 Monthly Work Puzzle</div>
        <p className="mt-2 text-xs">{puzzle.q}</p>
        <input autoFocus type="number" value={val} onChange={(e) => setVal(e.target.value)}
          className="mt-2 w-full rounded-md border border-border bg-input px-3 py-2 text-sm tabular outline-none focus:border-primary" />
        <div className="mt-3 flex justify-between gap-2">
          <button onClick={onClose} className="rounded-md bg-secondary px-3 py-1.5 text-[11px]">Cancel</button>
          <button onClick={() => onSubmit(Number(val) === puzzle.ans)} className="rounded-md bg-primary px-4 py-1.5 text-[11px] font-bold text-primary-foreground">
            Submit & Advance
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- End ----------
function EndScreen({ onReset, months, victory }: { onReset: () => void; months: number; victory: boolean }) {
  return (
    <div className="phone-overlay">
      <div className="dialog-card text-center">
        <div className="text-5xl">{victory ? "🌸" : "💀"}</div>
        <h2 className="mt-2 text-xl font-bold gold-text">{victory ? "True Ending" : "Bad Ending"}</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {victory ? `You ran Sakura Heights for ${months - 1} months.` : `Fell after ${months} months.`}
        </p>
        <button onClick={onReset} className="mt-4 rounded-lg bg-primary px-5 py-2 text-xs font-bold text-primary-foreground">Play Again</button>
      </div>
    </div>
  );
}

// ---------- Bottom nav button ----------
function NavBtn({ active, onClick, icon, label, big }: { active: boolean; onClick: () => void; icon: string; label: string; big?: boolean }) {
  return (
    <button onClick={onClick} className={`nav-btn ${active ? "nav-active" : ""} ${big ? "nav-big" : ""}`}>
      <span className="text-xl">{icon}</span>
      <span className="text-[9px] font-bold uppercase tracking-wider">{label}</span>
    </button>
  );
}

// ---------- Sakura BG ----------
function SakuraBG() {
  const petals = Array.from({ length: 14 }, (_, i) => ({
    left: (i * 7.3) % 100, delay: (i * 0.7) % 8, duration: 9 + (i % 5), size: 10 + (i % 4) * 4,
  }));
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {petals.map((p, i) => (
        <div key={i} className="absolute top-[-20px] animate-petal" style={{
          left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, fontSize: `${p.size}px`,
        }}>🌸</div>
      ))}
    </div>
  );
}
