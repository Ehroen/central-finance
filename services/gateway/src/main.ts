// Passerelle : la seule porte du site vers le backend.
// /api/<service>/<chemin> est transmis au service, avec le jeton interne et
// l'identité du membre (pour l'instant le profil choisi dans « Connecté en tant que » ;
// le service identite fournira une vraie session).

import { HttpError, INTERNAL_TOKEN, SERVICES, callService, serviceUrl, startService, type ServiceName } from "@cf/service-kit";

/** Services joignables depuis le site. */
const ROUTED: ServiceName[] = ["patrimoine", "noyau"];

// Rôle de chaque membre, demandé au service qui gère les membres (gardé 10 secondes).
let roles: { at: number; map: Map<string, "admin" | "membre"> } | null = null;
async function roleOf(memberId: string): Promise<"admin" | "membre"> {
  if (!roles || Date.now() - roles.at > 10_000) {
    const { members } = await callService<{ members: { id: string; role: "admin" | "membre" }[] }>("noyau", "/internal/members");
    roles = { at: Date.now(), map: new Map(members.map((m) => [m.id, m.role])) };
  }
  const role = roles.map.get(memberId);
  if (!role) {
    roles = null;
    throw new HttpError(401, "Membre inconnu.");
  }
  return role;
}

export const app = await startService({
  name: "gateway",
  port: SERVICES.gateway,
  requireInternalToken: false,
  routes: (app) => {
    // Le corps est transmis tel quel au service.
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

    app.all("/api/:service/*", async (req, reply) => {
      const { service } = req.params as { service: string; "*": string };
      if (!ROUTED.includes(service as ServiceName)) throw new HttpError(404, `Service inconnu : ${service}.`);
      const memberId = String(req.headers["x-cf-member"] ?? "");
      if (!memberId) throw new HttpError(401, "Aucun membre connecté.");
      const role = await roleOf(memberId);

      const rest = (req.params as { "*": string })["*"];
      const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
      let res: Response;
      try {
        res = await fetch(`${serviceUrl(service as ServiceName)}/${rest}${query}`, {
          method: req.method,
          headers: {
            "x-cf-internal-token": INTERNAL_TOKEN,
            "x-cf-member": memberId,
            "x-cf-role": role,
            ...(typeof req.body === "string" ? { "content-type": "application/json" } : {}),
          },
          body: typeof req.body === "string" && req.method !== "GET" ? req.body : undefined,
        });
      } catch {
        throw new HttpError(503, `Le service ${service} ne répond pas. Est-ce que « npm run dev » tourne ?`);
      }
      reply.status(res.status).header("content-type", res.headers.get("content-type") ?? "application/json");
      return reply.send(await res.text());
    });
  },
});
