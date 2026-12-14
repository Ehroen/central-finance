import { CATEGORY_ORDER, type Account, type Category, type Data } from "./types";

/** null = tout le foyer (vue admin), sinon l'identifiant d'un membre. */
export type Scope = string | null;

/** Tous les mois qui ont au moins un relevé, du plus ancien au plus récent. */
export function months(data: Data): string[] {
  const set = new Set<string>();
  for (const a of data.accounts) for (const s of a.statements) set.add(s.date);
  return [...set].sort();
}

export function latestMonth(data: Data): string {
  return months(data).at(-1) ?? "2026-12-01";
}

/** Le mois qui suit une date ISO (1er du mois). */
export function nextMonth(iso: string): string {
  const d = new Date(iso);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

export function previousMonth(iso: string): string {
  const d = new Date(iso);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
}

/** Solde d'un compte à une date : le dernier relevé connu à cette date. */
export function balanceAt(account: Account, date: string): number {
  let value = 0;
  for (const s of account.statements) if (s.date <= date) value = s.balance;
  return value;
}

export function shareOf(account: Account, scope: Scope): number {
  if (scope === null) return 1;
  return account.owners.find((o) => o.memberId === scope)?.share ?? 0;
}

export function accountsFor(data: Data, scope: Scope): Account[] {
  return data.accounts.filter((a) => shareOf(a, scope) > 0);
}

export function valueAt(account: Account, scope: Scope, date: string): number {
  return balanceAt(account, date) * shareOf(account, scope);
}

export function netWorthAt(data: Data, scope: Scope, date: string): number {
  return accountsFor(data, scope).reduce((sum, a) => sum + valueAt(a, scope, date), 0);
}

export function netWorthSeries(data: Data, scope: Scope): { date: string; value: number }[] {
  return months(data).map((date) => ({ date, value: Math.round(netWorthAt(data, scope, date)) }));
}

export type Totals = { net: number; assets: number; debts: number; monthDelta: number; yearDelta: number };

export function totals(data: Data, scope: Scope): Totals {
  const all = months(data);
  const last = all.at(-1) ?? "";
  const prev = all.at(-2) ?? last;
  const first = all.at(Math.max(0, all.length - 13)) ?? last;
  let assets = 0;
  let debts = 0;
  for (const a of accountsFor(data, scope)) {
    const v = valueAt(a, scope, last);
    if (v < 0) debts += v;
    else assets += v;
  }
  const net = assets + debts;
  return {
    net: Math.round(net),
    assets: Math.round(assets),
    debts: Math.round(debts),
    monthDelta: Math.round(net - netWorthAt(data, scope, prev)),
    yearDelta: Math.round(net - netWorthAt(data, scope, first)),
  };
}

export type CategoryLine = { category: Category; value: number; delta: number; accounts: number };

export function byCategory(data: Data, scope: Scope): CategoryLine[] {
  const all = months(data);
  const last = all.at(-1) ?? "";
  const prev = all.at(-2) ?? last;
  return CATEGORY_ORDER.map((category) => {
    const accounts = accountsFor(data, scope).filter((a) => a.category === category);
    const value = accounts.reduce((s, a) => s + valueAt(a, scope, last), 0);
    const before = accounts.reduce((s, a) => s + valueAt(a, scope, prev), 0);
    return { category, value: Math.round(value), delta: Math.round(value - before), accounts: accounts.length };
  }).filter((line) => line.accounts > 0);
}

export type MemberLine = { id: string; name: string; net: number; monthRatio: number };

export function memberLines(data: Data): MemberLine[] {
  const all = months(data);
  const last = all.at(-1) ?? "";
  const prev = all.at(-2) ?? last;
  return data.members.map((m) => {
    const now = netWorthAt(data, m.id, last);
    const before = netWorthAt(data, m.id, prev);
    return { id: m.id, name: m.name, net: Math.round(now), monthRatio: before === 0 ? 0 : (now - before) / Math.abs(before) };
  });
}
