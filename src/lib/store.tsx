"use client";

// Base de données locale de Central Finance.
// Toutes les saisies sont gardées dans le navigateur (localStorage) en attendant
// Supabase (phase 2). Les actions ci-dessous deviendront des appels à la base.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { SEED_DATA } from "./seed";
import type { Account, BudgetCategory, Data, Member, Subscription } from "./types";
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
      if (saved) setData(JSON.parse(saved) as Data);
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

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore doit être utilisé dans <StoreProvider>.");
  return store;
}
