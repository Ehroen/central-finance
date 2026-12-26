// Base SQLite du service noyau (fichier data/central-finance.db, l'ancienne base unique).
// Le noyau garde ce qui n'est pas encore découpé en services : budget, mouvements,
// abonnements, objectifs, taux, fiches d'aide et journal de l'assistant.
// Les comptes appartiennent au service patrimoine et les membres au service identite :
// leurs anciennes tables ne sont plus que lues, une fois, pour la reprise (loadLegacy…).

import { dataFile } from "@cf/service-kit";
import { getMeta as readMeta, openDatabase, setMeta, type Db } from "@cf/service-kit/db";
import { applyAction, type Action } from "@cf/domain/actions";
import type { CommunePrice } from "@cf/domain/estimation";
import { REGULATED, RATES_AS_OF } from "@cf/domain/regulated-rates";
import type { Account, BudgetCategory, Data, Goal, Member, PropertyDetails, Subscription, Transaction } from "@cf/domain/types";
import { KNOWLEDGE } from "./knowledge";
import { MIGRATIONS } from "./migrations";

const DB_FILE = process.env.CENTRAL_FINANCE_DB ?? dataFile("central-finance.db");

/** Les données du noyau : plus de comptes ni de membres, mais les plafonds de budget de chaque membre. */
export type Slice = Omit<Data, "accounts" | "members"> & { targets: Targets };
export type Targets = Record<string, NonNullable<Member["budgetTargets"]>>;

let opened: Db | null = null;

export function db(): Db {
  if (!opened) {
    const conn = openDatabase(DB_FILE, MIGRATIONS);
    syncReferenceData(conn);
    opened = conn;
  }
  return opened;
}

/** Taux réglementés et fiches d'aide : toujours alignés sur le code. */
function syncReferenceData(conn: Db) {
  const rate = conn.prepare(
    "INSERT INTO regulated_rates (kind, label, rate, ceiling, effective_from) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind) DO UPDATE SET label = excluded.label, rate = excluded.rate, ceiling = excluded.ceiling, effective_from = excluded.effective_from",
  );
  const doc = conn.prepare(
    "INSERT INTO knowledge_docs (slug, title, body, tags, source) VALUES (?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET title = excluded.title, body = excluded.body, tags = excluded.tags, source = excluded.source, updated_at = datetime('now') WHERE knowledge_docs.body <> excluded.body OR knowledge_docs.title <> excluded.title OR knowledge_docs.tags <> excluded.tags",
  );
  conn.transaction(() => {
    for (const [kind, r] of Object.entries(REGULATED)) rate.run(kind, r.label, r.rate, r.ceiling, RATES_AS_OF);
    for (const k of KNOWLEDGE) doc.run(k.slug, k.title, k.body, k.tags, k.source ?? null);
  })();
}

export const getMeta = (key: string) => readMeta(db(), key);

// ---------- Lecture ----------

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

/** Membres de l'ancienne base unique, pour la reprise par le service identite. */
export function loadLegacyMembers(conn: Db = db()): Member[] {
  return (conn.prepare("SELECT * FROM members ORDER BY created_at, rowid").all() as Row[]).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    role: r.role === "admin" ? "admin" : "membre",
    monthlyIncome: Number(r.monthly_income),
    idleThreshold: Number(r.idle_threshold),
    emergencyMonths: Number(r.emergency_months),
  }));
}

/** Comptes de l'ancienne base unique, pour la reprise par le service patrimoine. */
export function loadLegacyAccounts(conn: Db = db()): Account[] {
  const all = (sql: string) => conn.prepare(sql).all() as Row[];
  const owners = all("SELECT account_id, member_id, share FROM account_owners ORDER BY rowid");
  const statements = all("SELECT account_id, month, balance FROM statements ORDER BY month");
  const properties = all("SELECT * FROM properties");
  const estimates = all("SELECT * FROM property_estimates ORDER BY id");

  return all("SELECT * FROM accounts ORDER BY created_at, rowid").map((r) => {
    const id = String(r.id);
    const p = properties.find((x) => x.account_id === id);
    const est = estimates.filter((e) => e.account_id === id).at(-1);
    let property: PropertyDetails | undefined;
    if (p) {
      property = {
        kind: p.kind === "maison" ? "maison" : "appartement",
        communeCode: (p.commune_code as string | null) ?? undefined,
        communeName: String(p.commune_name),
        commune: p.commune_snapshot ? (JSON.parse(String(p.commune_snapshot)) as CommunePrice) : undefined,
        surface: Number(p.surface),
        rooms: num(p.rooms),
        condition: p.condition as PropertyDetails["condition"],
        outdoor: Boolean(p.has_outdoor),
        poorEnergy: Boolean(p.poor_energy),
        manualPricePerM2: num(p.manual_price_m2),
        purchasePrice: num(p.purchase_price),
        purchaseYear: num(p.purchase_year),
        loanAccountId: (p.loan_account_id as string | null) ?? undefined,
        estimate: est
          ? { pricePerM2: Number(est.price_m2), low: Number(est.low), mid: Number(est.mid), high: Number(est.high), year: Number(est.ref_year), source: String(est.source), date: String(est.month) }
          : undefined,
      };
    }
    return {
      id,
      name: String(r.name),
      institution: String(r.institution),
      category: r.category as Account["category"],
      regulated: (r.regulated_kind as Account["regulated"] | null) ?? undefined,
      owners: owners.filter((o) => o.account_id === id).map((o) => ({ memberId: String(o.member_id), share: Number(o.share) })),
      statements: statements.filter((s) => s.account_id === id).map((s) => ({ date: String(s.month), balance: Number(s.balance) })),
      property,
    };
  });
}

export function loadSlice(conn: Db = db()): Slice {
  const all = (sql: string) => conn.prepare(sql).all() as Row[];

  const targets: Targets = {};
  for (const r of all("SELECT member_id, category, amount FROM budget_targets ORDER BY rowid")) {
    (targets[String(r.member_id)] ??= {})[r.category as BudgetCategory] = Number(r.amount);
  }

  const budgetsMap = new Map<string, Data["budgets"][number]>();
  for (const r of all("SELECT member_id, month, category, amount FROM budget_entries ORDER BY month")) {
    const key = `${r.member_id}|${r.month}`;
    const b = budgetsMap.get(key) ?? { memberId: String(r.member_id), month: String(r.month), amounts: {} };
    b.amounts[r.category as BudgetCategory] = Number(r.amount);
    budgetsMap.set(key, b);
  }

  const transactions: Transaction[] = all("SELECT * FROM transactions ORDER BY date, rowid").map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    date: String(r.date),
    amount: Number(r.amount),
    type: r.type === "revenu" ? "revenu" : "depense",
    category: r.category as Transaction["category"],
    label: String(r.label),
  }));

  const subscriptions: Subscription[] = all("SELECT * FROM subscriptions ORDER BY rowid").map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    name: String(r.name),
    amount: Number(r.amount),
    frequency: r.frequency === "annuel" ? "annuel" : "mensuel",
    category: r.category as Subscription["category"],
    day: num(r.debit_day),
  }));

  const goals: Goal[] = all("SELECT * FROM goals ORDER BY rowid").map((r) => ({
    id: String(r.id),
    memberId: String(r.member_id),
    name: String(r.name),
    target: Number(r.target),
    saved: Number(r.saved),
    accountId: (r.account_id as string | null) ?? undefined,
    deadline: (r.deadline as string | null) ?? undefined,
  }));

  return { targets, budgets: [...budgetsMap.values()], subscriptions, transactions, goals };
}

// ---------- Écriture ----------

const EMPTY: Slice = { targets: {}, budgets: [], subscriptions: [], transactions: [], goals: [] };

/** applyAction travaille sur des membres : on lui en présente de réduits, avec leurs plafonds. */
const toMembers = (targets: Targets, also?: string): Member[] =>
  [...new Set([...Object.keys(targets), ...(also ? [also] : [])])].map((id) => ({ id, name: "", role: "membre", monthlyIncome: 0, idleThreshold: 0, emergencyMonths: 0, budgetTargets: targets[id] }));

/** Les données du noyau après l'action. */
export function applyToSlice({ targets, ...lists }: Slice, action: Action): Slice {
  const members = toMembers(targets, "memberId" in action ? action.memberId : undefined);
  const { budgets, subscriptions, transactions, goals, members: after } = applyAction({ ...lists, members, accounts: [] }, action);
  const kept = after.filter((m) => m.budgetTargets && Object.keys(m.budgetTargets).length > 0);
  return { budgets, subscriptions, transactions, goals, targets: Object.fromEntries(kept.map((m) => [m.id, m.budgetTargets!])) };
}

/** Applique une action à la base, dans une transaction. */
export function runAction(action: Action, check?: (before: Slice) => void) {
  const conn = db();
  conn.transaction(() => {
    const before = loadSlice(conn);
    check?.(before);
    const after = applyToSlice(before, action);
    if (action.type === "resetDemo" || action.type === "importData" || action.type === "startEmpty") {
      for (const t of ["goals", "subscriptions", "transactions", "budget_targets", "budget_entries"]) conn.prepare(`DELETE FROM ${t}`).run();
      writeDiff(conn, EMPTY, after);
      setMeta(conn, "demo", action.type === "resetDemo" ? "1" : "0");
    } else {
      writeDiff(conn, before, after);
      setMeta(conn, "demo", "0");
    }
  })();
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Écrit seulement ce qui a changé entre deux états. */
function writeDiff(conn: Db, before: Slice, after: Slice) {
  // Plafonds.
  for (const id of new Set([...Object.keys(before.targets), ...Object.keys(after.targets)])) {
    if (same(before.targets[id], after.targets[id])) continue;
    conn.prepare("DELETE FROM budget_targets WHERE member_id = ?").run(id);
    for (const [category, amount] of Object.entries(after.targets[id] ?? {})) {
      if (amount && amount > 0) conn.prepare("INSERT INTO budget_targets (member_id, category, amount) VALUES (?, ?, ?)").run(id, category, amount);
    }
  }

  // Totaux de budget.
  const key = (b: Data["budgets"][number]) => `${b.memberId}|${b.month}`;
  for (const b of after.budgets) {
    const old = before.budgets.find((x) => key(x) === key(b));
    if (old && same(old.amounts, b.amounts)) continue;
    conn.prepare("DELETE FROM budget_entries WHERE member_id = ? AND month = ?").run(b.memberId, b.month);
    for (const [category, amount] of Object.entries(b.amounts)) {
      if (amount !== undefined) conn.prepare("INSERT INTO budget_entries (member_id, month, category, amount) VALUES (?, ?, ?, ?)").run(b.memberId, b.month, category, amount);
    }
  }
  for (const b of before.budgets) {
    if (!after.budgets.some((x) => key(x) === key(b))) conn.prepare("DELETE FROM budget_entries WHERE member_id = ? AND month = ?").run(b.memberId, b.month);
  }

  // Mouvements, abonnements, objectifs : listes d'éléments avec un id.
  syncList(conn, before.transactions, after.transactions, "transactions", (t) =>
    conn
      .prepare(
        "INSERT INTO transactions (id, member_id, date, amount, type, category, label) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET member_id = excluded.member_id, date = excluded.date, amount = excluded.amount, type = excluded.type, category = excluded.category, label = excluded.label",
      )
      .run(t.id, t.memberId, t.date, t.amount, t.type, t.category, t.label),
  );
  syncList(conn, before.subscriptions, after.subscriptions, "subscriptions", (s) =>
    conn
      .prepare(
        "INSERT INTO subscriptions (id, member_id, name, amount, frequency, category, debit_day) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET member_id = excluded.member_id, name = excluded.name, amount = excluded.amount, frequency = excluded.frequency, category = excluded.category, debit_day = excluded.debit_day",
      )
      .run(s.id, s.memberId, s.name, s.amount, s.frequency, s.category, s.day ?? null),
  );
  syncList(conn, before.goals, after.goals, "goals", (g) =>
    conn
      .prepare(
        "INSERT INTO goals (id, member_id, name, target, saved, account_id, deadline) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET member_id = excluded.member_id, name = excluded.name, target = excluded.target, saved = excluded.saved, account_id = excluded.account_id, deadline = excluded.deadline",
      )
      .run(g.id, g.memberId, g.name, g.target, g.saved, g.accountId ?? null, g.deadline ?? null),
  );
}

function syncList<T extends { id: string }>(conn: Db, before: T[], after: T[], table: string, write: (item: T) => void) {
  for (const item of after) {
    const old = before.find((x) => x.id === item.id);
    if (!old || !same(old, item)) write(item);
  }
  for (const item of before) if (!after.some((x) => x.id === item.id)) conn.prepare(`DELETE FROM ${table} WHERE id = ?`).run(item.id);
}
