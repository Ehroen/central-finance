// Passerelle : la seule porte du site vers le backend.
// /api/<service>/<chemin> est transmis au service, avec le jeton interne et l'identité
// du membre. Cette identité vient de la session (cookie), vérifiée par le service
// identite ; tout ce que le navigateur prétend dans ses en-têtes est ignoré.

import { HttpError, INTERNAL_TOKEN, SERVICES, SESSION_COOKIE, callService, serviceUrl, startService, type ServiceName } from "@cf/service-kit";

/** Services joignables depuis le site. */
const ROUTED: ServiceName[] = ["identite", "patrimoine", "budget", "immobilier", "conseil", "assistant"];

/** Les seules routes ouvertes sans session (avec /api/health). */
const PUBLIC = new Set(["GET identite/setup", "POST identite/setup", "POST identite/login"]);

/** Ce que l'on peut faire tant qu'on n'a pas remplacé son mot de passe provisoire. */
const WITH_TEMPORARY_PASSWORD = new Set(["GET identite/me", "POST identite/password", "POST identite/logout"]);

type Session = { memberId: string; role: "admin" | "membre"; mustChangePassword: boolean };

// Sessions vérifiées, gardées 30 secondes. Toute écriture dans identite vide ce cache :
// une déconnexion ou un changement de rôle prend donc effet tout de suite.
const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; session: Session }>();
let generation = 0;
const forgetSessions = () => {
  generation++;
  cache.clear();
};

async function sessionOf(token: string | null): Promise<Session> {
  const refuse = () => new HttpError(401, "Connecte-toi pour continuer.");
  if (!token) throw refuse();
  const known = cache.get(token);
  if (known && Date.now() - known.at < CACHE_MS) return known.session;
  cache.delete(token);
  const asked = generation;
  const { session } = await callService<{ session: Session | null }>("identite", `/internal/session/${encodeURIComponent(token)}`).catch((err) => {
    if (err instanceof HttpError && err.status < 500) throw refuse();
    throw unavailable("identite");
  });
  if (!session) throw refuse();
  // Le cache a pu être vidé pendant la question : la réponse est peut-être déjà périmée.
  if (asked === generation) cache.set(token, { at: Date.now(), session });
  return session;
}

const unavailable = (service: string) => new HttpError(503, `Le service ${service} ne répond pas. Est-ce que « npm run dev » tourne ?`);

function readCookie(header: string | undefined): string | null {
  for (const part of (header ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === SESSION_COOKIE && value && /^[\w-]{20,100}$/.test(value)) return value;
  }
  return null;
}

export const app = await startService({
  name: "gateway",
  port: SERVICES.gateway,
  requireInternalToken: false,
  routes: (app) => {
    // Le corps est transmis tel quel au service. JSON seulement : un formulaire posté
    // depuis un autre site web est refusé.
    app.removeAllContentTypeParsers();
    app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => done(null, body));

    app.get("/api/health", async () => {
      const checks = await Promise.all(
        ROUTED.map(async (name) => {
          try {
            const res = await fetch(`${serviceUrl(name)}/health`);
            return [name, res.ok] as const;
          } catch {
            return [name, false] as const;
          }
        }),
      );
      return { gateway: true, services: Object.fromEntries(checks) };
    });

    app.all("/api/*", async (req, reply) => {
      const path = (req.params as { "*": string })["*"];
      const service = path.split("/")[0] as ServiceName;
      const rest = path.slice(service.length + 1);
      const route = `${req.method} ${path}`;

      const token = readCookie(req.headers.cookie);
      const session = PUBLIC.has(route) ? null : await sessionOf(token);
      if (session?.mustChangePassword && !WITH_TEMPORARY_PASSWORD.has(route)) throw new HttpError(403, "Choisis d'abord ton propre mot de passe.");
      if (!ROUTED.includes(service) || rest.split("/").includes("internal")) throw new HttpError(404, `Adresse inconnue : /api/${path}.`);

      const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
      const writesIdentity = service === "identite" && req.method !== "GET";
      let res: Response;
      try {
        res = await fetch(`${serviceUrl(service)}/${rest}${query}`, {
          method: req.method,
          headers: {
            "x-cf-internal-token": INTERNAL_TOKEN,
            ...(session ? { "x-cf-member": session.memberId, "x-cf-role": session.role } : {}),
            ...(session && token && service === "identite" ? { "x-cf-session": token } : {}),
            ...(typeof req.body === "string" ? { "content-type": "application/json" } : {}),
          },
          body: typeof req.body === "string" && req.method !== "GET" ? req.body : undefined,
        });
      } catch {
        throw unavailable(service);
      } finally {
        if (writesIdentity) forgetSessions();
      }
      reply.status(res.status).header("content-type", res.headers.get("content-type") ?? "application/json");
      // Seul le service identite pose un cookie.
      const setCookie = service === "identite" ? res.headers.getSetCookie() : [];
      if (setCookie.length) reply.header("set-cookie", setCookie);
      return reply.send(await res.text());
    });
  },
});
