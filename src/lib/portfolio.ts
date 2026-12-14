import { ACCOUNTS, MEMBERS, MONTHS, type Account, type Category } from "./demo-data";

/** null = tout le foyer (vue admin), sinon l'identifiant d'un membre. */
export type Scope = string | null;

export const LAST = MONTHS.length - 1;

export function shareOf(account: Account, scope: Scope): number {
  if (scope === null) return 1;
  return account.owners.find((o) => o.memberId === scope)?.share ?? 0;
}

export function accountsFor(scope: Scope): Account[] {
  return ACCOUNTS.filter((a) => shareOf(a, scope) > 0);
}

export function valueAt(account: Account, scope: Scope, month: number): number {
  return account.statements[month].balance * shareOf(account, scope);
}

export function netWorthAt(scope: Scope, month: number): number {
  return accountsFor(scope).reduce((sum, a) => sum + valueAt(a, scope, month), 0);
}

export function netWorthSeries(scope: Scope): { date: string; value: number }[] {
  return MONTHS.map((date, i) => ({ date, value: Math.round(netWorthAt(scope, i)) }));
}

export type Totals = { net: number; assets: number; debts: number; monthDelta: number; yearDelta: number };

export function totals(scope: Scope): Totals {
  let assets = 0;
  let debts = 0;
  for (const a of accountsFor(scope)) {
    const v = valueAt(a, scope, LAST);
    if (v < 0) debts += v;
    else assets += v;
  }
  const net = assets + debts;
  return {
    net: Math.round(net),
    assets: Math.round(assets),
    debts: Math.round(debts),
    monthDelta: Math.round(net - netWorthAt(scope, LAST - 1)),
    yearDelta: Math.round(net - netWorthAt(scope, 0)),
  };
}

export type CategoryLine = { category: Category; value: number; delta: number; accounts: number };

const CATEGORY_ORDER: Category[] = ["immobilier", "assurance-vie", "bourse", "epargne-reglementee", "courant", "crypto", "credit"];

export function byCategory(scope: Scope): CategoryLine[] {
  return CATEGORY_ORDER.map((category) => {
    const accounts = accountsFor(scope).filter((a) => a.category === category);
    const value = accounts.reduce((s, a) => s + valueAt(a, scope, LAST), 0);
    const prev = accounts.reduce((s, a) => s + valueAt(a, scope, LAST - 1), 0);
    return { category, value: Math.round(value), delta: Math.round(value - prev), accounts: accounts.length };
  }).filter((line) => line.accounts > 0);
}

export type MemberLine = { id: string; name: string; net: number; monthRatio: number };

export function memberLines(): MemberLine[] {
  return MEMBERS.map((m) => {
    const now = netWorthAt(m.id, LAST);
    const prev = netWorthAt(m.id, LAST - 1);
    return { id: m.id, name: m.name, net: Math.round(now), monthRatio: prev === 0 ? 0 : (now - prev) / Math.abs(prev) };
  });
}
