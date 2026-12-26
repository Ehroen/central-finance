"use client";

// Données de Central Finance, côté navigateur.
// Le site ne parle qu'à la passerelle (/api/<service>/…). Chaque service renvoie sa
// part des données, limitée à ce que le membre connecté a le droit de voir :
// le service patrimoine les comptes, le noyau le reste. Chaque modification est
// appliquée tout de suite à l'écran puis envoyée au(x) service(s) concerné(s).
// Seuls le membre « connecté » et les préférences d'affichage restent dans le navigateur.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { applyAction, newId, normalizeData, type Action } from "@cf/domain/actions";
import { SEED_DATA } from "@cf/domain/seed";
import type { Account, BudgetCategory, Data, Goal, Member, Subscription, Transaction } from "@cf/domain/types";
import type { Scope } from "@cf/domain/portfolio";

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
  /** Appel à un service via la passerelle, au nom du membre connecté (chemin sans /api/, ex. « noyau/communes?q=lyon »). */
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
};

const StoreContext = createContext<Store | null>(null);

type ServiceName = "patrimoine" | "noyau";

/** Le ou les services qui enregistrent chaque action. */
function servicesFor(action: Action): ServiceName[] {
  switch (action.type) {
    case "saveStatements":
    case "addAccount":
    case "updateAccount":
      return ["patrimoine"];
    case "deleteAccount":
      // Le noyau détache aussi les objectifs liés au compte.
      return ["patrimoine", "noyau"];
    case "resetDemo":
    case "importData":
      return ["patrimoine", "noyau"];
    default:
      return ["noyau"];
  }
}

async function api<T>(memberId: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    headers: { "x-cf-member": memberId, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

/** Assemble les parts renvoyées par chaque service. */
async function fetchData(memberId: string): Promise<{ data: Data; demo: boolean }> {
  const [noyau, patrimoine] = await Promise.all([
    api<{ data: Data; demo: boolean }>(memberId, "noyau/snapshot"),
    api<{ accounts: Account[]; demo: boolean }>(memberId, "patrimoine/snapshot"),
  ]);
  return { data: { ...noyau.data, accounts: patrimoine.accounts }, demo: noyau.demo && patrimoine.demo };
}

async function postAction(memberId: string, action: Action): Promise<void> {
  for (const service of servicesFor(action)) await api(memberId, `${service}/actions`, { action });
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
  const meRef = useRef(meId);

  const fetchApi = useCallback(
    (path: string, init?: RequestInit) =>
      fetch(`/api/${path}`, { cache: "no-store", ...init, headers: { ...init?.headers, "x-cf-member": meRef.current, ...(init?.body ? { "Content-Type": "application/json" } : {}) } }),
    [],
  );

  const reload = useCallback(async () => {
    try {
      const { data: fresh } = await fetchData(meRef.current);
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
          await postAction(meRef.current, action);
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
  }, []);

  // Données du membre connecté, rechargées quand on change de profil.
  useEffect(() => {
    if (!loaded) return;
    meRef.current = meId;
    let cancelled = false;
    (async () => {
      try {
        await queue.current; // les modifications en cours d'envoi passent d'abord
        const { data: fresh, demo } = await fetchData(meId);
        if (cancelled) return;
        const legacy = localStorage.getItem(LEGACY_DATA_KEY);
        const admin = fresh.members.find((m) => m.id === meId)?.role === "admin";
        if (demo && legacy && admin) {
          // Base encore vierge et anciennes saisies dans le navigateur : on les importe une fois.
          const imported = normalizeData(JSON.parse(legacy) as Partial<Data>);
          setData(imported);
          await postAction(meId, { type: "importData", data: imported });
          localStorage.setItem(LEGACY_BACKUP_KEY, legacy);
          localStorage.removeItem(LEGACY_DATA_KEY);
        } else {
          setData(fresh);
        }
        if (!cancelled) {
          setDbStatus("ok");
          setDbError(null);
        }
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "erreur inconnue";
        // Profil enregistré qui n'existe plus : on revient à l'administrateur de la démo.
        if (message === "Membre inconnu." && meId !== SEED_DATA.members[0].id) {
          setMeId(SEED_DATA.members[0].id);
          return;
        }
        setDbStatus("erreur");
        setDbError(message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loaded, meId]);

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
      fetchApi,
      resetDemo: () => {
        dispatch({ type: "resetDemo" });
        setMeId(SEED_DATA.members[0].id);
      },
      prefs,
      setPrefs: (patch) => setPrefsState((p) => ({ ...p, ...patch })),
    };
  }, [data, dbStatus, dbError, meId, adminScope, dispatch, fetchApi, prefs]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore doit être utilisé dans <StoreProvider>.");
  return store;
}
