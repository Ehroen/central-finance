"use client";

// Base de données locale de Central Finance.
// Toutes les saisies sont gardées dans le navigateur (localStorage) en attendant
// Supabase (phase 2). Les actions ci-dessous deviendront des appels à la base.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { SEED_DATA } from "./seed";
import type { Account, BudgetCategory, Data, Goal, Member, Subscription, Transaction } from "./types";
import type { Scope } from "./portfolio";

const STORAGE_KEY = "central-finance:data:v1";
const USER_KEY = "central-finance:user:v1";
const PREFS_KEY = "central-finance:prefs:v1";

/** Préférences d'affichage gardées dans le navigateur. */
export type Prefs = {
  /** true : la saisie du mois démarre avec des champs vides au lieu du dernier solde connu. */
  emptyEntry: boolean;
};
const DEFAULT_PREFS: Prefs = { emptyEntry: false };

type Store = {
  data: Data;
  /** Le membre « connecté ». Une vraie connexion arrive en phase 2. */
  me: Member;
  isAdmin: boolean;
  setMe: (memberId: string) => void;
  /** Périmètre affiché : tout le foyer (admin seulement) ou un membre. */
  scope: Scope;
  setScope: (scope: Scope) => void;
  saveStatements: (date: string, entries: { accountId: string; balance: number }[]) => void;
  addAccount: (account: Omit<Account, "id" | "statements">, openingBalance: number, date: string) => void;
  updateAccount: (accountId: string, patch: Partial<Pick<Account, "name" | "institution" | "category" | "regulated" | "owners" | "property">>) => void;
  deleteAccount: (accountId: string) => void;
  updateMember: (memberId: string, patch: Partial<Omit<Member, "id">>) => void;
  addMember: (name: string) => void;
  setBudgetAmount: (memberId: string, month: string, category: BudgetCategory, amount: number) => void;
  copyBudget: (memberId: string, fromMonth: string, toMonth: string) => void;
  saveSubscription: (sub: Omit<Subscription, "id"> & { id?: string }) => void;
  deleteSubscription: (id: string) => void;
  clearBudget: (memberId: string, month: string) => void;
  setBudgetTarget: (memberId: string, category: BudgetCategory, amount: number | null) => void;
  addTransaction: (t: Omit<Transaction, "id">) => void;
  deleteTransaction: (id: string) => void;
  saveGoal: (goal: Omit<Goal, "id"> & { id?: string }) => void;
  deleteGoal: (id: string) => void;
  resetDemo: () => void;
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
};

const StoreContext = createContext<Store | null>(null);

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(SEED_DATA);
  const [meId, setMeId] = useState<string>(SEED_DATA.members[0].id);
  const [loaded, setLoaded] = useState(false);
  const [adminScope, setAdminScope] = useState<Scope>(null);
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);

  // Lecture de la sauvegarde au premier affichage.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const savedUser = localStorage.getItem(USER_KEY);
      const savedPrefs = localStorage.getItem(PREFS_KEY);
      /* eslint-disable react-hooks/set-state-in-effect -- synchronisation unique avec le stockage du navigateur */
      if (saved) setData(migrate(JSON.parse(saved) as Partial<Data>));
      if (savedUser) setMeId(savedUser);
      if (savedPrefs) setPrefsState({ ...DEFAULT_PREFS, ...(JSON.parse(savedPrefs) as Partial<Prefs>) });
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {
      // Sauvegarde illisible : on repart des données de démonstration.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data, loaded]);

  useEffect(() => {
    if (loaded) localStorage.setItem(USER_KEY, meId);
  }, [meId, loaded]);

  useEffect(() => {
    if (loaded) localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }, [prefs, loaded]);

  const update = useCallback((fn: (d: Data) => Data) => setData((d) => fn(d)), []);

  const store = useMemo<Store>(() => {
    const me = data.members.find((m) => m.id === meId) ?? data.members[0];
    const isAdmin = me.role === "admin";
    return {
      data,
      me,
      isAdmin,
      setMe: (id) => {
        setMeId(id);
        setAdminScope(null);
      },
      scope: isAdmin ? adminScope : me.id,
      setScope: (next) => {
        if (isAdmin) setAdminScope(next);
      },
      saveStatements: (date, entries) =>
        update((d) => ({
          ...d,
          accounts: d.accounts.map((a) => {
            const entry = entries.find((e) => e.accountId === a.id);
            if (!entry) return a;
            const others = a.statements.filter((s) => s.date !== date);
            return { ...a, statements: [...others, { date, balance: entry.balance }].sort((x, y) => x.date.localeCompare(y.date)) };
          }),
        })),
      addAccount: (account, openingBalance, date) =>
        update((d) => ({ ...d, accounts: [...d.accounts, { ...account, id: newId("compte"), statements: [{ date, balance: openingBalance }] }] })),
      updateAccount: (accountId, patch) =>
        update((d) => ({ ...d, accounts: d.accounts.map((a) => (a.id === accountId ? { ...a, ...patch } : a)) })),
      deleteAccount: (accountId) => update((d) => ({ ...d, accounts: d.accounts.filter((a) => a.id !== accountId) })),
      updateMember: (memberId, patch) =>
        update((d) => ({ ...d, members: d.members.map((m) => (m.id === memberId ? { ...m, ...patch } : m)) })),
      addMember: (name) =>
        update((d) => ({
          ...d,
          members: [...d.members, { id: newId("membre"), name, role: "membre", monthlyIncome: 0, idleThreshold: 2000, emergencyMonths: 3 }],
        })),
      setBudgetAmount: (memberId, month, category, amount) =>
        update((d) => {
          const exists = d.budgets.some((b) => b.memberId === memberId && b.month === month);
          const budgets = exists
            ? d.budgets.map((b) => (b.memberId === memberId && b.month === month ? { ...b, amounts: { ...b.amounts, [category]: amount } } : b))
            : [...d.budgets, { memberId, month, amounts: { [category]: amount } }];
          return { ...d, budgets };
        }),
      copyBudget: (memberId, fromMonth, toMonth) =>
        update((d) => {
          const from = d.budgets.find((b) => b.memberId === memberId && b.month === fromMonth);
          if (!from) return d;
          const rest = d.budgets.filter((b) => !(b.memberId === memberId && b.month === toMonth));
          return { ...d, budgets: [...rest, { memberId, month: toMonth, amounts: { ...from.amounts } }] };
        }),
      saveSubscription: (sub) =>
        update((d) => {
          if (sub.id) return { ...d, subscriptions: d.subscriptions.map((s) => (s.id === sub.id ? { ...s, ...sub, id: s.id } : s)) };
          return { ...d, subscriptions: [...d.subscriptions, { ...sub, id: newId("abo") }] };
        }),
      setBudgetTarget: (memberId, category, amount) =>
        update((d) => ({
          ...d,
          members: d.members.map((m) => {
            if (m.id !== memberId) return m;
            const targets = { ...m.budgetTargets };
            if (amount && amount > 0) targets[category] = amount;
            else delete targets[category];
            return { ...m, budgetTargets: targets };
          }),
        })),
      addTransaction: (t) => update((d) => ({ ...d, transactions: [...d.transactions, { ...t, id: newId("mvt") }] })),
      deleteTransaction: (id) => update((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== id) })),
      saveGoal: (goal) =>
        update((d) => {
          if (goal.id) return { ...d, goals: d.goals.map((g) => (g.id === goal.id ? { ...g, ...goal, id: g.id } : g)) };
          return { ...d, goals: [...d.goals, { ...goal, id: newId("objectif") }] };
        }),
      deleteGoal: (id) => update((d) => ({ ...d, goals: d.goals.filter((g) => g.id !== id) })),
      clearBudget: (memberId, month) => update((d) => ({ ...d, budgets: d.budgets.filter((b) => !(b.memberId === memberId && b.month === month)) })),
      deleteSubscription: (id) => update((d) => ({ ...d, subscriptions: d.subscriptions.filter((s) => s.id !== id) })),
      resetDemo: () => {
        setData(SEED_DATA);
        setMeId(SEED_DATA.members[0].id);
      },
      prefs,
      setPrefs: (patch) => setPrefsState((p) => ({ ...p, ...patch })),
    };
  }, [data, meId, adminScope, update, prefs]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

/** Complète une sauvegarde d'une version précédente avec les nouveautés. */
function migrate(saved: Partial<Data>): Data {
  const fresh = !saved.transactions;
  return {
    ...SEED_DATA,
    ...saved,
    // Les dépenses de décembre de Matthieu passent en détail dans les données de démonstration.
    budgets: (saved.budgets ?? SEED_DATA.budgets).filter((b) => !(fresh && b.memberId === "matthieu" && b.month === "2026-12-01")),
    members: (saved.members ?? SEED_DATA.members).map((m) => ({ ...m, budgetTargets: m.budgetTargets ?? SEED_DATA.members.find((x) => x.id === m.id)?.budgetTargets })),
    transactions: saved.transactions ?? SEED_DATA.transactions,
    goals: saved.goals ?? SEED_DATA.goals,
    subscriptions: (saved.subscriptions ?? SEED_DATA.subscriptions).map((s) => ({ ...s, day: s.day ?? SEED_DATA.subscriptions.find((x) => x.id === s.id)?.day })),
  };
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore doit être utilisé dans <StoreProvider>.");
  return store;
}
