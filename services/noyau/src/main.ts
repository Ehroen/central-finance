// Service noyau (temporaire) : ce qui n'est pas encore découpé en services.
//   POST /assistant           { messages } : question à l'assistant
//   GET  /internal/legacy-members   membres de l'ancienne base (reprise par le service identite)
//   GET  /internal/legacy-accounts  comptes de l'ancienne base (reprise par le service patrimoine)
//   GET  /internal/legacy-budget    budget de l'ancienne base (reprise par le service budget)

import { HttpError, SERVICES, requireService, startService } from "@cf/service-kit";
import { AssistantError, askAssistant, type ChatMessage } from "./assistant";
import { getMeta, loadLegacyAccounts, loadLegacyBudget, loadLegacyMembers } from "./db";

await startService({
  name: "noyau",
  port: SERVICES.noyau,
  routes: (app) => {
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

    app.get("/internal/legacy-budget", async (req) => {
      requireService(req.caller);
      return { budget: loadLegacyBudget(), demo: getMeta("demo") === "1" };
    });
  },
});
