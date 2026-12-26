// Appels du navigateur vers la passerelle (/api/<service>/…). La session est dans un
// cookie que le navigateur joint tout seul et que le code de la page ne peut pas lire.

import type { Action } from "@cf/domain/actions";

export type ServiceName = "identite" | "patrimoine" | "budget" | "immobilier" | "conseil" | "assistant";

/** Le compte de connexion de la personne connectée. */
export type MyLogin = { memberId: string; email: string; mustChangePassword: boolean; household: "a-choisir" | "pret" };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export const LOGIN_PAGE = "/connexion";

/** Changement de page complet : rien des données affichées ne reste en mémoire. */
export function goTo(path: string): Promise<never> {
  window.location.replace(path);
  return new Promise(() => {}); // la page se ferme : ce qui attendait la réponse n'a plus lieu d'être
}

/** Appel à un service. Sans session valable, on part vers la page de connexion. */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`/api/${path}`, { cache: "no-store", ...init, headers: { ...init?.headers, ...(init?.body ? { "Content-Type": "application/json" } : {}) } });
  if (res.status === 401 && window.location.pathname !== LOGIN_PAGE) return goTo(LOGIN_PAGE);
  return res;
}

/** GET sans corps, POST avec. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await apiFetch(path, body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) });
  } catch {
    throw new ApiError("Impossible de joindre l'application. Est-ce qu'elle tourne toujours ?", 0);
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(json.error ?? `L'application a répondu une erreur (${res.status}).`, res.status);
  return json;
}

/** Le ou les services qui enregistrent chaque action. */
function servicesFor(action: Action): ServiceName[] {
  switch (action.type) {
    case "saveStatements":
    case "addAccount":
    case "updateAccount":
    case "deleteAccount": // patrimoine prévient lui-même budget (objectifs liés) et immobilier (détails du bien)
      return ["patrimoine"];
    case "saveProperty":
      return ["immobilier"];
    case "updateMember":
    case "addMember":
      return ["identite"];
    case "resetDemo":
    case "startEmpty":
    case "importData":
      // identite en dernier : si un service échoue avant, le choix reste à refaire.
      return ["patrimoine", "immobilier", "budget", "identite"];
    default:
      return ["budget"];
  }
}

export async function postAction(action: Action): Promise<void> {
  for (const service of servicesFor(action)) await api(`${service}/actions`, { action });
}
