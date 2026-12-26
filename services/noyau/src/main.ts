// Service noyau (temporaire) : ce qui n'est pas encore découpé en services.
//   GET  /snapshot            budget, plafonds, mouvements, abonnements, objectifs visibles par l'appelant
//   POST /actions             { action }
//   GET  /communes?q=         prix au m² des communes (estimation immobilière)
//   POST /assistant           { messages } : question à l'assistant
//   GET  /internal/legacy-members   membres de l'ancienne base (reprise par le service identite)
//   GET  /internal/legacy-accounts  comptes de l'ancienne base (reprise par le service patrimoine)

import type { Action } from "@cf/domain/actions";
import { HttpError, SERVICES, requireService, startService } from "@cf/service-kit";
import { AssistantError, askAssistant, type ChatMessage } from "./assistant";
import { getMeta, loadLegacyAccounts, loadLegacyMembers, loadSlice, runAction } from "./db";
import { assertCanWrite, visibleSlice } from "./domain";
import { searchCommunes } from "./dvf";

await startService({
  name: "noyau",
  port: SERVICES.noyau,
  routes: (app) => {
    app.get("/snapshot", async (req) => visibleSlice(loadSlice(), req.caller));

    app.post("/actions", async (req) => {
      const action = (req.body as { action?: Action }).action;
      if (!action?.type) throw new HttpError(400, "Action manquante.");
      runAction(action, (before) => assertCanWrite(before, req.caller, action));
      return { ok: true };
    });

    app.get("/communes", async (req) => {
      const q = String((req.query as { q?: string }).q ?? "");
      try {
        return { communes: await searchCommunes(q) };
      } catch (err) {
        throw new HttpError(
          503,
          `Les prix par commune ne sont pas disponibles (${err instanceof Error ? err.message : "erreur inconnue"}). Vérifie la connexion internet, ou saisis un prix au m² à la main.`,
        );
      }
    });

    app.post("/assistant", async (req) => {
      if (!req.caller.memberId) throw new HttpError(401, "Aucun membre connecté.");
      const messages = ((req.body as { messages?: ChatMessage[] }).messages ?? []).filter(
        (m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string",
      );
      try {
        return await askAssistant(req.caller.memberId, messages);
      } catch (err) {
        if (err instanceof AssistantError) throw new HttpError(err.status, err.message);
        throw err;
      }
    });

    app.get("/internal/legacy-members", async (req) => {
      requireService(req.caller);
      return { members: loadLegacyMembers(), demo: getMeta("demo") === "1" };
    });

    app.get("/internal/legacy-accounts", async (req) => {
      requireService(req.caller);
      return { accounts: loadLegacyAccounts(), demo: getMeta("demo") === "1" };
    });
  },
});
