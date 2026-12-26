// Service patrimoine : comptes, titulaires et parts, relevés mensuels, biens.
//   GET  /snapshot  comptes visibles par l'appelant
//   POST /actions   { action } : modification (saisie des soldes, ajout, suppression…)

import type { Action } from "@cf/domain/actions";
import type { Account } from "@cf/domain/types";
import { SERVICES, callService, requireService, startService } from "@cf/service-kit";
import { openDb } from "./db";
import { Patrimoine } from "./service";

const patrimoine = new Patrimoine(
  openDb(),
  () => callService<{ accounts: Account[]; demo: boolean }>("noyau", "/internal/legacy-accounts"),
  async (accountId) => {
    await callService("budget", "/internal/account-deleted", { method: "POST", body: { accountId } });
  },
);

await startService({
  name: "patrimoine",
  port: SERVICES.patrimoine,
  routes: (app) => {
    app.get("/snapshot", async (req) => patrimoine.snapshot(req.caller));
    app.post("/actions", async (req) => {
      await patrimoine.run(req.caller, (req.body as { action: Action }).action);
      return { ok: true };
    });
    // Tous les comptes, pour les autres services (assistant, pistes).
    app.get("/internal/accounts", async (req) => {
      requireService(req.caller);
      return patrimoine.snapshot(req.caller);
    });
  },
});
