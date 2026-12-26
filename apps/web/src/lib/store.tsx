"use client";

// Données de Central Finance, côté navigateur.
// Le site ne parle qu'à la passerelle (/api/<service>/…). Chaque service renvoie sa
// part des données, limitée à ce que la personne connectée a le droit de voir :
// identite les membres, patrimoine les comptes, le noyau le reste. Chaque modification
// est appliquée tout de suite à l'écran puis envoyée au(x) service(s) concerné(s).
// Seules les préférences d'affichage restent dans le navigateur.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { EMPTY_DATA, applyAction, newId, type Action } from "@cf/domain/actions";
import type { Account, BudgetCategory, Data, Goal, Member, Subscription, Transaction } from "@cf/domain/types";
import type { Scope } from "@cf/domain/portfolio";
import { LOGIN_PAGE, api, apiFetch, goTo, postAction, type MyLogin } from "./api";

const PREFS_KEY = "central-finance:prefs:v1";

/** Préférences d'affichage gardées dans le navigateur. */
export type Prefs = {
  /** true : la saisie du mois démarre avec des champs vides au lieu du dernier solde connu. */
  emptyEntry: boolean;
};
const DEFAULT_PREFS: Prefs = { emptyEntry: false };

/** Premier chargement des données : « erreur » si elles n'ont pas pu arriver. */
export type DbStatus = "chargement" | "ok" | "erreur";

/** Compte de connexion d'un membre, tel que l'admin le voit. */
export type Login = { memberId: string; email: string; mustChangePassword: boolean };

type Store = {
  data: Data;
  dbStatus: DbStatus;
  dbError: string | null;
  /** Recharge tout depuis les services. */
  reload: () => Promise<void>;
  /** Le membre connecté. */
  me: Member;
  isAdmin: boolean;
  /** Comptes de connexion : tous pour l'admin, le sien pour un membre. */
  logins: Login[];
  logout: () => Promise<void>;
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
  /** Remplace toutes les données : démonstration, ou foyer vide (il ne reste que soi). */
  restart: (from: "demo" | "vide") => void;
  /** Appel à un service via la passerelle (chemin sans /api/, ex. « noyau/communes?q=lyon »). */
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
};

const StoreContext = createContext<Store | null>(null);

/** En attendant de savoir qui est connecté (rien n'est affiché à ce moment-là). */
const NOBODY: Member = { id: "", name: "", role: "membre", monthlyIncome: 0, idleThreshold: 0, emergencyMonths: 3 };

type Loaded = { meId: string; data: Data; logins: Login[] };

/** Assemble les parts renvoyées par chaque service. */
async function fetchAll(): Promise<Loaded> {
  const login = await api<MyLogin>("identite/me");
  // Mot de passe provisoire à changer, ou foyer à choisir : la suite se passe là-bas.
  if (login.mustChangePassword || login.household === "a-choisir") return goTo(LOGIN_PAGE);
  const [identite, noyau, patrimoine] = await Promise.all([
    api<{ members: Member[]; logins: Login[] }>("identite/members"),
    api<Omit<Data, "members" | "accounts"> & { targets: Record<string, Member["budgetTargets"]> }>("noyau/snapshot"),
    api<{ accounts: Account[] }>("patrimoine/snapshot"),
  ]);
  const { targets, ...rest } = noyau;
  return {
    meId: login.memberId,
    logins: identite.logins,
    data: { ...rest, accounts: patrimoine.accounts, members: identite.members.map((m) => ({ ...m, budgetTargets: targets[m.id] })) },
  };
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "erreur inconnue");

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [{ data, meId, logins }, setLoaded] = useState<Loaded>({ data: EMPTY_DATA, meId: "", logins: [] });
  const [adminScope, setAdminScope] = useState<Scope>(null);
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [dbStatus, setDbStatus] = useState<DbStatus>("chargement");
  const [dbError, setDbError] = useState<string | null>(null);
  // Les actions partent une par une, dans l'ordre où elles ont été faites.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const reload = useCallback(async () => {
    try {
      setLoaded(await fetchAll());
      setDbStatus("ok");
    } catch (err) {
      // Déjà affiché : on garde l'écran et on prévient. Sinon : page d'erreur (DataGate).
      setDbStatus((s) => (s === "ok" ? s : "erreur"));
      setDbError(messageOf(err));
    }
  }, []);

  const dispatch = useCallback(
    (action: Action) => {
      setLoaded((l) => ({ ...l, data: applyAction(l.data, action) }));
      queue.current = queue.current.then(async () => {
        try {
          await postAction(action);
          setDbError(null);
        } catch (err) {
          // Refusé ou injoignable : on réaffiche ce qui est vraiment enregistré.
          await reload();
          setDbError(`La dernière modification n'a pas été enregistrée (${messageOf(err)}).`);
        }
      });
    },
    [reload],
  );

  // Premier affichage : préférences du navigateur, puis données des services.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronisation unique avec le stockage du navigateur
      if (saved) setPrefsState({ ...DEFAULT_PREFS, ...(JSON.parse(saved) as Partial<Prefs>) });
    } catch {
      // Préférences illisibles : valeurs par défaut.
    }
    void reload();
  }, [reload]);

  const store = useMemo<Store>(() => {
    const me = data.members.find((m) => m.id === meId) ?? NOBODY;
    const isAdmin = me.role === "admin";
    return {
      data,
      dbStatus,
      dbError,
      reload,
      me,
      isAdmin,
      logins,
      logout: async () => {
        await queue.current; // les modifications en cours d'envoi passent d'abord
        await api("identite/logout", {}).catch((err) => setDbError(`Déconnexion impossible (${messageOf(err)}).`));
        await goTo(LOGIN_PAGE);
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
      fetchApi: apiFetch,
      restart: (from) => {
        // Tout change, y compris le membre relié à la personne connectée : on repart d'une page neuve.
        queue.current = queue.current.then(async () => {
          try {
            await postAction(from === "demo" ? { type: "resetDemo" } : { type: "startEmpty", memberId: meId });
            await goTo("/");
          } catch (err) {
            await reload();
            setDbError(`Le remplacement des données a échoué (${messageOf(err)}).`);
          }
        });
      },
      prefs,
      setPrefs: (patch) => {
        const next = { ...prefs, ...patch };
        setPrefsState(next);
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      },
    };
  }, [data, dbStatus, dbError, meId, logins, adminScope, dispatch, reload, prefs]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore doit être utilisé dans <StoreProvider>.");
  return store;
}
