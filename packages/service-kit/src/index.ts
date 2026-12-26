// Socle commun des services Central Finance.
// Chaque service est un petit serveur Fastify qui :
// - répond à GET /health (santé, sans jeton) ;
// - n'accepte que les appels qui portent le jeton interne (posé par la passerelle
//   ou par un autre service), pour qu'on ne puisse pas contourner la passerelle ;
// - sait qui l'appelle (membre et rôle, transmis par la passerelle).

import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Racine du dépôt. Ses fichiers .env.local puis .env (secrets, ex. ANTHROPIC_API_KEY) sont lus au démarrage. */
export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
for (const file of [".env.local", ".env"]) {
  const envPath = path.join(REPO_ROOT, file);
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

export type Role = "admin" | "membre" | "service";

/** Qui appelle : un membre (via la passerelle) ou un autre service. */
export type Caller = { memberId: string | null; role: Role };

declare module "fastify" {
  interface FastifyRequest {
    caller: Caller;
  }
}

/** Jeton partagé entre la passerelle et les services. À changer en production (variable CF_INTERNAL_TOKEN). */
export const INTERNAL_TOKEN = process.env.CF_INTERNAL_TOKEN ?? "dev-interne";

/** Cookie de session du navigateur, posé par le service identite et lu par la passerelle. */
export const SESSION_COOKIE = "cf_session";

/** Dossier des bases SQLite : <dépôt>/data par défaut. */
export const DATA_DIR = process.env.CF_DATA_DIR ?? path.join(REPO_ROOT, "data");

export const dataFile = (name: string) => path.join(DATA_DIR, name);

/** Les services et leur port local. L'adresse se change avec CF_<NOM>_URL (ex. dans Docker). */
export const SERVICES = {
  gateway: 4000,
  identite: 4001,
  patrimoine: 4002,
  budget: 4003,
  immobilier: 4004,
  conseil: 4005,
  assistant: 4006,
} as const;

export type ServiceName = keyof typeof SERVICES;

export function serviceUrl(name: ServiceName): string {
  return process.env[`CF_${name.toUpperCase()}_URL`] ?? `http://localhost:${SERVICES[name]}`;
}

/** Erreur avec un code HTTP, renvoyée telle quelle à l'appelant. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const isPrivileged = (c: Caller) => c.role === "admin" || c.role === "service";

export function requireAdmin(c: Caller) {
  if (!isPrivileged(c)) throw new HttpError(403, "Réservé à l'administrateur du foyer.");
}

export function requireService(c: Caller) {
  if (c.role !== "service") throw new HttpError(403, "Appel réservé aux services internes.");
}

type ServiceOptions = {
  name: string;
  port: number;
  /** false pour la passerelle, seule porte ouverte au site. */
  requireInternalToken?: boolean;
  routes: (app: FastifyInstance) => void | Promise<void>;
};

export async function startService({ name, port, requireInternalToken = true, routes }: ServiceOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: process.env.CF_LOG_LEVEL ?? "warn" }, bodyLimit: 20 * 1024 * 1024 });

  app.decorateRequest("caller", null as unknown as Caller);
  app.addHook("onRequest", async (req) => {
    if (req.url === "/health") return;
    if (requireInternalToken && req.headers["x-cf-internal-token"] !== INTERNAL_TOKEN) {
      throw new HttpError(401, "Appel refusé : passe par la passerelle.");
    }
    req.caller = callerFrom(req);
  });

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    const status = err instanceof HttpError ? err.status : (err.statusCode ?? 500);
    if (status >= 500) app.log.error(err);
    reply.status(status).send({ error: err.message || "Erreur interne." });
  });

  app.get("/health", async () => ({ service: name, ok: true }));
  await routes(app);

  const host = process.env.CF_HOST ?? "127.0.0.1";
  const address = await app.listen({ port: Number(process.env.PORT ?? port), host });
  console.log(`[${name}] prêt sur ${address}`);
  return app;
}

function callerFrom(req: FastifyRequest): Caller {
  const role = String(req.headers["x-cf-role"] ?? "");
  const memberId = req.headers["x-cf-member"] ? String(req.headers["x-cf-member"]) : null;
  if (role === "admin" || role === "membre" || role === "service") return { memberId, role };
  return { memberId: null, role: "membre" };
}

/** Appel d'un service vers un autre : jeton interne, avec les droits d'un service (ou ceux d'un membre si on les passe). */
export async function callService<T>(name: ServiceName, route: string, init: { method?: string; body?: unknown; caller?: Caller } = {}): Promise<T> {
  const caller = init.caller ?? { memberId: null, role: "service" };
  const res = await fetch(`${serviceUrl(name)}${route}`, {
    method: init.method ?? "GET",
    headers: {
      "x-cf-internal-token": INTERNAL_TOKEN,
      "x-cf-role": caller.role,
      ...(caller.memberId ? { "x-cf-member": caller.memberId } : {}),
      ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new HttpError(res.status, body.error ?? `${name} a répondu ${res.status}`);
  return body;
}
