export const GOAL = 50_000_000; // win at ₹5 crore net worth
export const LIMIT = 120; // months allowed

export const SITES = [
  { name: "Family Tower", price: 7_000_000, rent: 16000 },
  { name: "Suburb Tower", price: 8_000_000, rent: 20000 },
  { name: "IT Park Tower", price: 14_000_000, rent: 32000 },
  { name: "City Centre Tower", price: 24_000_000, rent: 52000 },
];
export const UPGRADES = [
  { id: "cctv", name: "Security cameras", cost: 150000, note: "Fewer late payers" },
  { id: "solar", name: "Solar panels", cost: 400000, note: "Saves ₹6,000 a month" },
  { id: "gym", name: "Residents’ gym", cost: 500000, note: "Rent +6%" },
  { id: "lift", name: "Lift", cost: 800000, note: "Rent +8%" },
];
export const BUSINESSES = [
  { id: "tea", name: "Tea stall", cost: 200000, profit: 18000, swing: 0.6, towers: 1 },
  { id: "laundry", name: "Laundry", cost: 500000, profit: 40000, swing: 0.6, towers: 1 },
  { id: "grocery", name: "Grocery store", cost: 1200000, profit: 90000, swing: 0.9, towers: 2 },
  { id: "fitness", name: "Fitness centre", cost: 2500000, profit: 175000, swing: 1.3, towers: 3 },
];
export const RENT_PLANS = {
  low: { label: "Below market", mult: 0.9, leave: 0.01, fill: 0.9 },
  market: { label: "Market", mult: 1, leave: 0.03, fill: 0.65 },
  high: { label: "Premium", mult: 1.15, leave: 0.07, fill: 0.35 },
};
export type Plan = keyof typeof RENT_PLANS;
export type Home = { name: string | null; due: number; deposit: number; notice: boolean };
export type Tower = { site: number; homes: Home[]; condition: number; plan: Plan; upgrades: string[]; insured: boolean; loan: number; emi: number };
export type State = {
  v: 2; month: number; cash: number; towers: Tower[]; biz: Record<string, number>;
  red: number; log: string[]; history: number[]; status: "playing" | "won" | "lost";
};

const NAMES = ["Sharma", "Patil", "Khan", "Iyer", "Joshi", "Fernandes", "Deshmukh", "Gupta", "Nair", "Shaikh", "Kulkarni", "Das"];
export const inr = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(Math.round(n)).toLocaleString("en-IN")}`;
const growth = (month: number, rate: number) => (1 + rate) ** Math.floor((month - 1) / 12);
export const price = (site: number, month: number) => Math.round(SITES[site].price * growth(month, 0.06));
export const rentOf = (t: Tower, month: number) =>
  Math.round(SITES[t.site].rent * growth(month, 0.05) * RENT_PLANS[t.plan].mult *
    (t.upgrades.includes("gym") ? 1.06 : 1) * (t.upgrades.includes("lift") ? 1.08 : 1));
export const running = (t: Tower) => 33000 + t.site * 8000 - (t.upgrades.includes("solar") ? 6000 : 0) + (t.insured ? 3000 : 0);
export const buyCost = (site: number, month: number) => Math.round(price(site, month) * 0.26); // 20% down + 6% stamp duty
export const repairCost = (t: Tower) => (100 - t.condition) * 2000;

const tenant = (rent: number): Home => ({ name: NAMES[Math.floor(Math.random() * NAMES.length)], due: 0, deposit: rent * 2, notice: false });
const empty = (): Home => ({ name: null, due: 0, deposit: 0, notice: false });

export function newGame(): State {
  const t: Tower = { site: 0, homes: [], condition: 80, plan: "market", upgrades: [], insured: false, loan: 0, emi: 0 };
  t.homes = Array.from({ length: 9 }, (_, i) => (i < 7 ? { ...tenant(16000), name: NAMES[i] } : empty()));
  return { v: 2, month: 1, cash: 500000, towers: [t], biz: {}, red: 0, log: ["You inherited Family Tower: 9 homes, 7 rented."], history: [], status: "playing" };
}

export function netWorth(s: State) {
  const towers = s.towers.reduce((n, t) => n + price(t.site, s.month) * (0.7 + t.condition * 0.003) - t.loan - t.homes.reduce((d, h) => d + h.deposit, 0), 0);
  const biz = BUSINESSES.reduce((n, b) => n + b.cost * (s.biz[b.id] ?? 0) * 0.7, 0);
  return Math.round(s.cash + towers + biz);
}

export type Action =
  | { type: "next" } | { type: "new" } | { type: "load"; state: State }
  | { type: "buy"; site: number } | { type: "business"; id: string }
  | { type: "plan"; tower: number; plan: Plan } | { type: "repair"; tower: number } | { type: "insure"; tower: number }
  | { type: "upgrade"; tower: number; id: string }
  | { type: "remind" | "deposit" | "notice"; tower: number; home: number };

export function reducer(prev: State, a: Action): State {
  if (a.type === "new") return newGame();
  if (a.type === "load") return a.state;
  if (prev.status !== "playing") return prev;
  const s = structuredClone(prev);
  const say = (m: string) => { s.log = [`Month ${s.month}: ${m}`, ...s.log].slice(0, 40); };

  if (a.type === "next") return nextMonth(s, say);
  if (a.type === "buy") {
    const cost = buyCost(a.site, s.month);
    if (s.cash < cost || s.towers.some((t) => t.site === a.site)) return prev;
    const loan = Math.round(price(a.site, s.month) * 0.8);
    const r = 0.09 / 12;
    s.cash -= cost;
    s.towers.push({ site: a.site, homes: Array.from({ length: 9 }, empty), condition: 90, plan: "market", upgrades: [], insured: false, loan, emi: Math.round((loan * r) / (1 - (1 + r) ** -240)) });
    say(`Bought ${SITES[a.site].name} with a bank loan of ${inr(loan)}.`);
    return s;
  }
  if (a.type === "business") {
    const b = BUSINESSES.find((x) => x.id === a.id)!;
    const level = s.biz[b.id] ?? 0;
    if (level >= 3 || s.cash < b.cost || s.towers.length < b.towers) return prev;
    s.cash -= b.cost;
    s.biz[b.id] = level + 1;
    say(level ? `Expanded your ${b.name.toLowerCase()}.` : `Opened a ${b.name.toLowerCase()}.`);
    return s;
  }
  const t = s.towers[a.tower];
  if (!t) return prev;
  if (a.type === "plan") t.plan = a.plan;
  else if (a.type === "insure") t.insured = !t.insured;
  else if (a.type === "repair") {
    if (s.cash < repairCost(t) || t.condition >= 100) return prev;
    s.cash -= repairCost(t); t.condition = 100; say(`Repaired ${SITES[t.site].name}.`);
  } else if (a.type === "upgrade") {
    const u = UPGRADES.find((x) => x.id === a.id)!;
    if (s.cash < u.cost || t.upgrades.includes(u.id)) return prev;
    s.cash -= u.cost; t.upgrades.push(u.id); say(`Added ${u.name.toLowerCase()} to ${SITES[t.site].name}.`);
  } else {
    const h = t.homes[a.home];
    if (!h?.name) return prev;
    if (a.type === "remind") {
      if (!h.due) return prev;
      if (Math.random() < 0.5) { s.cash += h.due; say(`${h.name} paid ${inr(h.due)} after a reminder.`); h.due = 0; }
      else say(`${h.name} asked for more time.`);
    } else if (a.type === "deposit") {
      const used = Math.min(h.due, h.deposit);
      if (!used) return prev;
      s.cash += used; h.due -= used; h.deposit -= used; say(`Took ${inr(used)} from ${h.name}’s deposit.`);
    } else { h.notice = true; say(`Gave ${h.name} notice. They leave next month.`); }
  }
  return s;
}

function nextMonth(s: State, say: (m: string) => void): State {
  let rent = 0, costs = 0, profit = 0;
  for (const t of s.towers) {
    const full = rentOf(t, s.month);
    const plan = RENT_PLANS[t.plan];
    const name = SITES[t.site].name;
    t.homes.forEach((h, i) => {
      if (h.name) {
        const leaving = h.notice || Math.random() < plan.leave + (t.condition < 50 ? 0.08 : 0);
        const late = Math.random() < (t.upgrades.includes("cctv") ? 0.04 : 0.09) + (t.plan === "high" ? 0.04 : 0);
        if (!h.notice) { if (late) h.due += full; else rent += full; }
        if (leaving) {
          // deposit is returned after deducting unpaid rent
          s.cash -= Math.max(0, h.deposit - h.due);
          say(`${h.name} left ${name}.`);
          t.homes[i] = empty();
        }
      } else if (Math.random() < plan.fill * (t.condition / 100)) {
        t.homes[i] = tenant(full);
        rent += full * 2; // deposit
      }
    });
    if (Math.random() < 0.08) {
      const bill = 40000 + Math.floor(Math.random() * 110000);
      if (t.insured) say(`Water leak at ${name}. Insurance paid ${inr(bill)}.`);
      else { costs += bill; say(`Water leak at ${name} cost ${inr(bill)}.`); }
    }
    costs += running(t);
    t.condition = Math.max(20, t.condition - 2);
    if (t.loan > 0) {
      const interest = t.loan * 0.0075;
      const pay = Math.min(t.emi, t.loan + interest);
      t.loan = Math.max(0, Math.round(t.loan + interest - pay));
      costs += pay;
    }
  }
  for (const b of BUSINESSES) {
    const level = s.biz[b.id] ?? 0;
    if (level) profit += Math.round(b.profit * level * (1 + (Math.random() * 2 - 1) * b.swing));
  }
  const tax = Math.max(0, Math.round((rent + profit - costs) * 0.1));
  s.cash = Math.round(s.cash + rent + profit - costs - tax);
  say(`Money in ${inr(rent)}, business ${inr(profit)}, costs ${inr(costs)}, tax ${inr(tax)}.`);
  s.month += 1;
  s.history = [...s.history, netWorth(s)].slice(-60);
  s.red = s.cash < 0 ? s.red + 1 : 0;
  if (s.red >= 3) s.status = "lost";
  else if (netWorth(s) >= GOAL) s.status = "won";
  else if (s.month > LIMIT) s.status = "lost";
  return s;
}
