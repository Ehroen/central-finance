// Base SQLite du service budget (data/budget.db) : dépenses par catégorie, plafonds,
// mouvements, abonnements, objectifs d'épargne.

import { dataFile } from "@cf/service-kit";
import { getMeta, openDatabase, setMeta, type Db } from "@cf/service-kit/db";
import type { BudgetCategory, BudgetData, Data, Goal, Subscription, Transaction } from "@cf/domain/types";
import { MIGRATIONS } from "./migrations";

export { getMeta, setMeta, type Db };

export const openDb = (file = process.env.CF_BUDGET_DB ?? dataFile("budget.db")): Db => openDatabase(file, MIGRATIONS);

export const EMPTY: BudgetData = { targets: {}, budgets: [], subscriptions: [], transactions: [], goals: [] };

// ---------- Lecture ----------

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

export function loadBudget(conn: Db): BudgetData {
  const all = (sql: string) => conn.prepare(sql).all() as Row[];

  const targets: BudgetData["targets"] = {};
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

export function clearBudget(conn: Db) {
  for (const t of ["goals", "subscriptions", "transactions", "budget_targets", "budget_entries"]) conn.prepare(`DELETE FROM ${t}`).run();
}

/** Un compte a été supprimé : les objectifs qui le suivaient redeviennent manuels. */
export function detachAccount(conn: Db, accountId: string) {
  conn.prepare("UPDATE goals SET account_id = NULL WHERE account_id = ?").run(accountId);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Écrit seulement ce qui a changé entre deux états. */
export function writeBudget(conn: Db, before: BudgetData, after: BudgetData) {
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
