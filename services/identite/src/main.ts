// Service identite : membres du foyer, comptes de connexion, sessions.
//   GET  /setup          faut-il créer le compte administrateur ? (sans session)
//   POST /setup          { name, email, password } : le crée et connecte (sans session)
//   POST /login          { email, password } (sans session)
//   POST /logout
//   GET  /me             compte de connexion de l'appelant
//   POST /password       { current, next }
//   GET  /members        membres visibles et leurs comptes de connexion
//   POST /actions        { action } : ajouter, modifier un membre, remplacer tout le foyer
//   POST /invitations    { memberId, email } : mot de passe provisoire (admin)
//   GET  /internal/session/:id   à qui est cette session (pour la passerelle)
//   GET  /internal/members       tous les membres (pour les autres services)

import type { Action } from "@cf/domain/actions";
import type { Member } from "@cf/domain/types";
import { HttpError, SERVICES, SESSION_COOKIE, callService, requireService, startService } from "@cf/service-kit";
import { Identite, SESSION_DAYS, openDb } from "./service";

const identite = new Identite(openDb(), async () => {
  const [noyau, patrimoine] = await Promise.all([
    callService<{ members: Member[]; demo: boolean }>("noyau", "/internal/legacy-members"),
    callService<{ demo: boolean }>("patrimoine", "/internal/accounts"),
  ]);
  return { members: noyau.members, demo: noyau.demo && patrimoine.demo };
});

// Pas d'attribut Secure : la V1 tourne en http sur le réseau de la maison.
const cookie = (value: string, maxAge: number) => `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
const opened = (token: string) => cookie(token, SESSION_DAYS * 24 * 3600);

await startService({
  name: "identite",
  port: SERVICES.identite,
  routes: (app) => {
    const body = (req: { body: unknown }) => (req.body ?? {}) as Record<string, unknown>;
    /** L'identifiant de session, transmis par la passerelle. */
    const token = (req: { headers: Record<string, unknown> }) => String(req.headers["x-cf-session"] ?? "");

    app.get("/setup", async () => identite.setupState());
    app.post("/setup", async (req, reply) => {
      reply.header("set-cookie", opened(await identite.setup(body(req))));
      return { ok: true };
    });
    app.post("/login", async (req, reply) => {
      reply.header("set-cookie", opened(await identite.login(body(req))));
      return { ok: true };
    });
    app.post("/logout", async (req, reply) => {
      identite.logout(token(req));
      reply.header("set-cookie", cookie("", 0));
      return { ok: true };
    });
    app.get("/me", async (req) => identite.me(req.caller));
    app.post("/password", async (req) => {
      await identite.changePassword(req.caller, token(req), body(req));
      return { ok: true };
    });

    app.get("/members", async (req) => identite.members(req.caller));
    app.post("/actions", async (req) => {
      const action = body(req).action as Action | undefined;
      if (!action?.type) throw new HttpError(400, "Action manquante.");
      await identite.run(req.caller, action);
      return { ok: true };
    });
    app.post("/invitations", async (req) => identite.invite(req.caller, body(req)));

    app.get("/internal/session/:id", async (req) => {
      requireService(req.caller);
      return { session: identite.session((req.params as { id: string }).id) };
    });
    app.get("/internal/members", async (req) => {
      requireService(req.caller);
      return { members: (await identite.members(req.caller)).members };
    });
  },
});
