"use client";

// Données de Central Finance, côté navigateur.
// La source de vérité est la base SQLite locale (data/central-finance.db),
// lue via /api/data. Chaque modification est appliquée tout de suite à l'écran
// puis envoyée à /api/actions, qui l'enregistre dans la base.
// Seuls le membre « connecté » et les préférences d'affichage restent dans le navigateur.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { applyAction, newId, normalizeData, type Action } from "./actions";
import { SEED_DATA } from "./seed";
import type { Account, BudgetCategory, Data, Goal, Member, Subscription, Transaction } from "./types";
import type { Scope } from "./portfolio";

/** Ancienne sauvegarde du navigateur (avant la base) : importée une fois puis gardée en copie. */
const LEGACY_DATA_KEY = "central-finance:data:v1";
const LEGACY_BACKUP_KEY = "central-finance:data:v1:importee";
const USER_KEY = "central-finance:user:v1";
const PREFS_KEY = "central-finance:prefs:v1";

/** Préférences d'affichage gardées dans le navigateur. */
export type Prefs = {
  /** true : la saisie du mois démarre avec des champs vides au lieu du dernier solde connu. */
  emptyEntry: boolean;
};
const DEFAULT_PREFS: Prefs = { emptyEntry: false };

export type DbStatus = "chargement" | "ok" | "erreur";

type Store = {
  data: Data;
  /** État de la liaison avec la base locale. */
  dbStatus: DbStatus;
  dbError: string | null;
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

async function fetchData(): Promise<{ data: Data; demo: boolean }> {
  const res = await fetch("/api/data", { cache: "no-store" });
  const body = (await res.json()) as { data?: Data; demo?: boolean; error?: string };
  if (!res.ok || !body.data) throw new Error(body.error ?? `HTTP ${res.status}`);
  return { data: body.data, demo: Boolean(body.demo) };
}

async function postAction(action: Action): Promise<void> {
  const res = await fetch("/api/actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<Data>(SEED_DATA);
  const [meId, setMeId] = useState<string>(SEED_DATA.members[0].id);
  const [loaded, setLoaded] = useState(false);
  const [adminScope, setAdminScope] = useState<Scope>(null);
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [dbStatus, setDbStatus] = useState<DbStatus>("chargement");
  const [dbError, setDbError] = useState<string | null>(null);
  // Les actions partent une par une, dans l'ordre où elles ont été faites.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const reload = useCallback(async () => {
    try {
      const { data: fresh } = await fetchData();
      setData(fresh);
      setDbStatus("ok");
    } catch (err) {
      setDbStatus("erreur");
      setDbError(err instanceof Error ? err.message : "erreur inconnue");
    }
  }, []);

  const dispatch = useCallback(
    (action: Action) => {
      setData((d) => applyAction(d, action));
      queue.current = queue.current.then(async () => {
        try {
          await postAction(action);
          setDbError(null);
        } catch (err) {
          // La base a refusé : on réaffiche ce qu'elle contient vraiment.
          setDbError(`La dernière modification n'a pas été enregistrée (${err instanceof Error ? err.message : "erreur inconnue"}).`);
          await reload();
        }
      });
    },
    [reload],
  );

  // Premier affichage : préférences du navigateur, puis données de la base.
  useEffect(() => {
    try {
      const savedUser = localStorage.getItem(USER_KEY);
      const savedPrefs = localStorage.getItem(PREFS_KEY);
      /* eslint-disable react-hooks/set-state-in-effect -- synchronisation unique avec le stockage du navigateur */
      if (savedUser) setMeId(savedUser);
      if (savedPrefs) setPrefsState({ ...DEFAULT_PREFS, ...(JSON.parse(savedPrefs) as Partial<Prefs>) });
      /* eslint-enable react-hooks/set-state-in-effect */
    } catch {
      // Préférences illisibles : valeurs par défaut.
    }
    setLoaded(true);

    let cancelled = false;
    (async () => {
      try {
        const { data: fresh, demo } = await fetchData();
        if (cancelled) return;
        const legacy = localStorage.getItem(LEGACY_DATA_KEY);
        if (demo && legacy) {
          // Base encore vierge et anciennes saisies dans le navigateur : on les importe une fois.
          const imported = normalizeData(JSON.parse(legacy) as Partial<Data>);
          setData(imported);
          await postAction({ type: "importData", data: imported });
          localStorage.setItem(LEGACY_BACKUP_KEY, legacy);
          localStorage.removeItem(LEGACY_DATA_KEY);
        } else {
          setData(fresh);
        }
        if (!cancelled) setDbStatus("ok");
      } catch (err) {
        if (cancelled) return;
        setDbStatus("erreur");
        setDbError(err instanceof Error ? err.message : "erreur inconnue");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(USER_KEY, meId);
  }, [meId, loaded]);

  useEffect(() => {
    if (loaded) localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }, [prefs, loaded]);

  const store = useMemo<Store>(() => {
    const me = data.members.find((m) => m.id === meId) ?? data.members[0];
    const isAdmin = me.role === "admin";
    return {
      data,
      dbStatus,
      dbError,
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
      saveStatements: (date, entries) => dispatch({ type: "saveStatements", date, entries }),
      addAccount: (account, openingBalance, date) => dispatch({ type: "addAccount", account: { ...account, id: newId("compte") }, openingBalance, date }),
      updateAccount: (accountId, patch) => dispatch({ type: "updateAccount", accountId, patch }),
      deleteAccount: (accountId) => dispatch({ type: "deleteAccount", accountId }),
      updateMember: (memberId, patch) => dispatch({ type: "updateMember", memberId, patch }),
      addMember: (name) => dispatch({ type: "addMember", id: newId("membre"), name }),
      setBudgetAmount: (memberId, month, category, amount) => dispatch({ type: "setBudgetAmount", memberId, month, category, amount }),
      copyBudget: (memberId, fromMonth, toMonth) => dispatch({ type: "copyBudget", memberId, fromMonth, toMonth }),
      saveSubscription: (sub) => dispatch({ type: "saveSubscription", sub: { ...sub, id: sub.id ?? newId("abo") } }),
      deleteSubscription: (id) => dispatch({ type: "deleteSubscription", id }),
      clearBudget: (memberId, month) => dispatch({ type: "clearBudget", memberId, month }),
      setBudgetTarget: (memberId, category, amount) => dispatch({ type: "setBudgetTarget", memberId, category, amount }),
      addTransaction: (t) => dispatch({ type: "addTransaction", transaction: { ...t, id: newId("mvt") } }),
      deleteTransaction: (id) => dispatch({ type: "deleteTransaction", id }),
      saveGoal: (goal) => dispatch({ type: "saveGoal", goal: { ...goal, id: goal.id ?? newId("objectif") } }),
      deleteGoal: (id) => dispatch({ type: "deleteGoal", id }),
      resetDemo: () => {
        dispatch({ type: "resetDemo" });
        setMeId(SEED_DATA.members[0].id);
      },
      prefs,
      setPrefs: (patch) => setPrefsState((p) => ({ ...p, ...patch })),
    };
  }, [data, dbStatus, dbError, meId, adminScope, dispatch, prefs]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore doit être utilisé dans <StoreProvider>.");
  return store;
}
