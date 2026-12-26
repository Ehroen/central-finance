"use client";

// Données de Central Finance, côté navigateur.
// Le site ne parle qu'à la passerelle (/api/<service>/…). Chaque service renvoie sa
// part des données, limitée à ce que la personne connectée a le droit de voir :
// identite les membres, patrimoine les comptes, immobilier les biens, budget le reste ; conseil en tire
// les pistes et garde les taux des livrets. Chaque modification
// est appliquée tout de suite à l'écran puis envoyée au(x) service(s) concerné(s).
// Seules les préférences d'affichage restent dans le navigateur.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { EMPTY_DATA, applyAction, newId, type AccountPatch, type Action, type PropertyInput } from "@cf/domain/actions";
import { INITIAL_RULES, type Advice, type RateChange, type Rules } from "@cf/domain/advice";
import type { Insight } from "@cf/domain/insights";
import { assemble, withProperties, type Account, type BudgetCategory, type BudgetData, type Data, type Goal, type Member, type Property, type Subscription, type Transaction } from "@cf/domain/types";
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
  /** Pistes du périmètre affiché, calculées par le service conseil, la plus importante d'abord. */
  pistes: Insight[];
  /** Taux des livrets et seuils des règles. */
  advice: Advice;
  /** Nouveaux taux à partir d'une date (admin). Répond true si c'est enregistré. */
  saveRates: (change: RateChange) => Promise<boolean>;
  deleteRates: (from: string) => Promise<boolean>;
  saveRules: (rules: Rules) => Promise<boolean>;
  /** Comptes de connexion : tous pour l'admin, le sien pour un membre. */
  logins: Login[];
  logout: () => Promise<void>;
  /** Périmètre affiché : tout le foyer (admin seulement) ou un membre. */
  scope: Scope;
  setScope: (scope: Scope) => void;
  saveStatements: (date: string, entries: { accountId: string; balance: number }[]) => void;
  /** Renvoie l'identifiant du nouveau compte. */
  addAccount: (account: Omit<Account, "id" | "statements" | "property">, openingBalance: number, date: string) => string;
  updateAccount: (accountId: string, patch: AccountPatch) => void;
  deleteAccount: (accountId: string) => void;
  /** Détails d'un bien immobilier ; accountId est son compte. */
  saveProperty: (accountId: string, property: PropertyInput) => void;
  /** Estime un bien avec les prix du moment et l'ajoute à son historique. Se termine quand c'est affiché. */
  estimateProperty: (accountId: string) => Promise<boolean>;
  /** La même chose pour tous les biens (admin). */
  estimateAll: () => Promise<boolean>;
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
  /** Appel à un service via la passerelle (chemin sans /api/, ex. « immobilier/communes?q=lyon »). */
  fetchApi: (path: string, init?: RequestInit) => Promise<Response>;
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
};

const StoreContext = createContext<Store | null>(null);

/** En attendant de savoir qui est connecté (rien n'est affiché à ce moment-là). */
const NOBODY: Member = { id: "", name: "", role: "membre", monthlyIncome: 0, idleThreshold: 0, emergencyMonths: 3 };

type Loaded = { meId: string; data: Data; logins: Login[]; advice: Advice; pistes: Insight[] };

/** Avant l'arrivée des données : rien n'est affiché. */
const NO_RATES = { from: "", rates: { "livret-a": { rate: 0, ceiling: 1 }, ldds: { rate: 0, ceiling: 1 }, lep: { rate: 0, ceiling: 1 } } };
const NOTHING: Loaded = { meId: "", data: EMPTY_DATA, logins: [], advice: { current: NO_RATES, history: [], rules: INITIAL_RULES }, pistes: [] };

const fetchPistes = async () => (await api<{ pistes: Insight[] }>("conseil/pistes")).pistes;

/** Assemble les parts renvoyées par chaque service. */
async function fetchAll(): Promise<Loaded> {
  const login = await api<MyLogin>("identite/me");
  // Mot de passe provisoire à changer, ou foyer à choisir : la suite se passe là-bas.
  if (login.mustChangePassword || login.household === "a-choisir") return goTo(LOGIN_PAGE);
  const [{ members, logins }, budget, { accounts }, { properties }, advice, pistes] = await Promise.all([
    api<{ members: Member[]; logins: Login[] }>("identite/members"),
    api<BudgetData>("budget/snapshot"),
    api<{ accounts: Account[] }>("patrimoine/snapshot"),
    api<{ properties: Property[] }>("immobilier/snapshot"),
    api<Advice>("conseil/snapshot"),
    fetchPistes(),
  ]);
  return { meId: login.memberId, logins, data: assemble({ accounts, properties, members, budget }), advice, pistes };
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "erreur inconnue");

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [{ data, meId, logins, advice, pistes }, setLoaded] = useState<Loaded>(NOTHING);
  const [adminScope, setAdminScope] = useState<Scope>(null);
  const [prefs, setPrefsState] = useState<Prefs>(DEFAULT_PREFS);
  const [dbStatus, setDbStatus] = useState<DbStatus>("chargement");
  const [dbError, setDbError] = useState<string | null>(null);
  // Les actions partent une par une, dans l'ordre où elles ont été faites.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);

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

  /** Fait passer une modification après les précédentes. Répond true si elle est enregistrée. */
  const enqueue = useCallback(
    (send: () => Promise<void>, failure: string): Promise<boolean> => {
      waiting.current++;
      const sent = queue.current.then(async () => {
        let ok = true;
        try {
          await send();
          setDbError(null);
        } catch (err) {
          ok = false;
          // Refusé ou injoignable : on réaffiche ce qui est vraiment enregistré.
          await reload();
          setDbError(`${failure} (${messageOf(err)}).`);
        }
        // Les pistes dépendent de tout le reste : recalculées une fois la dernière modification passée.
        if (--waiting.current > 0) return ok;
        try {
          const pistes = await fetchPistes();
          setLoaded((l) => ({ ...l, pistes }));
        } catch (err) {
          setDbError((e) => e ?? `Les pistes n'ont pas pu être recalculées (${messageOf(err)}).`);
        }
        return ok;
      });
      queue.current = sent;
      return sent;
    },
    [reload],
  );

  const dispatch = useCallback(
    (action: Action) => {
      setLoaded((l) => ({ ...l, data: applyAction(l.data, action) }));
      void enqueue(() => postAction(action), "La dernière modification n'a pas été enregistrée");
    },
    [enqueue],
  );

  /** Le calcul se fait dans le service immobilier : on affiche les biens qu'il renvoie. */
  const estimate = useCallback(
    (path: string, body: object) =>
      enqueue(async () => {
        const { property, properties = [] } = await api<{ property?: Property; properties?: Property[] }>(`immobilier/${path}`, body);
        setLoaded((l) => ({ ...l, data: { ...l.data, accounts: withProperties(l.data.accounts, property ? [property] : properties) } }));
      }, "L'estimation n'a pas pu se faire"),
    [enqueue],
  );

  const saveAdvice = useCallback(
    (path: string, body: object) =>
      enqueue(async () => {
        const advice = await api<Advice>(`conseil/${path}`, body);
        setLoaded((l) => ({ ...l, advice }));
      }, "Les réglages n'ont pas été enregistrés"),
    [enqueue],
  );

  // Premier affichage : préférences du navigateur, puis données des services.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      if (saved) setPrefsState({ ...DEFAULT_PREFS, ...(JSON.parse(saved) as Partial<Prefs>) });
    } catch {
      // Préférences illisibles : valeurs par défaut.
    }
    void reload();
  }, [reload]);

  const store = useMemo<Store>(() => {
    const me = data.members.find((m) => m.id === meId) ?? NOBODY;
    const isAdmin = me.role === "admin";
    const scope = isAdmin ? adminScope : me.id;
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
      scope,
      pistes: scope === null ? pistes : pistes.filter((p) => p.memberId === scope),
      advice,
      saveRates: (change) => saveAdvice("taux", change),
      deleteRates: (from) => saveAdvice("taux/supprimer", { from }),
      saveRules: (rules) => saveAdvice("seuils", rules),
      setScope: (next) => {
        if (isAdmin) setAdminScope(next);
      },
      saveStatements: (date, entries) => dispatch({ type: "saveStatements", date, entries }),
      addAccount: (account, openingBalance, date) => {
        const id = newId("compte");
        dispatch({ type: "addAccount", account: { ...account, id }, openingBalance, date });
        return id;
      },
      updateAccount: (accountId, patch) => dispatch({ type: "updateAccount", accountId, patch }),
      deleteAccount: (accountId) => dispatch({ type: "deleteAccount", accountId }),
      saveProperty: (accountId, property) => dispatch({ type: "saveProperty", accountId, property }),
      estimateProperty: (accountId) => estimate("estimate", { accountId }),
      estimateAll: () => estimate("estimate-all", {}),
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
  }, [data, dbStatus, dbError, meId, logins, advice, pistes, adminScope, dispatch, estimate, saveAdvice, reload, prefs]);

  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore doit être utilisé dans <StoreProvider>.");
  return store;
}
