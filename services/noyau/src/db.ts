// Base SQLite du service noyau (fichier data/central-finance.db, l'ancienne base unique).
// Le noyau garde ce qui n'est pas encore découpé en services : taux, fiches d'aide et
// journal de l'assistant. Les comptes (patrimoine), les membres (identite) et le budget
// (budget) ont leur service : leurs anciennes tables ne sont plus que lues, une fois,
// pour la reprise (loadLegacy…).

import { dataFile } from "@cf/service-kit";
import { getMeta as readMeta, openDatabase, type Db } from "@cf/service-kit/db";
import type { CommunePrice } from "@cf/domain/estimation";
import { REGULATED, RATES_AS_OF } from "@cf/domain/regulated-rates";
import type { Account, BudgetCategory, BudgetData, Data, Goal, Member, PropertyDetails, Subscription, Transaction } from "@cf/domain/types";
import { KNOWLEDGE } from "./knowledge";
import { MIGRATIONS } from "./migrations";

const DB_FILE = process.env.CENTRAL_FINANCE_DB ?? dataFile("central-finance.db");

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

/** Budget de l'ancienne base unique, pour la reprise par le service budget. */
export function loadLegacyBudget(conn: Db = db()): BudgetData {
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
