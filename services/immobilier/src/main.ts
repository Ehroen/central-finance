// Service immobilier : détails des biens, estimations et leur historique, prix par commune.
// La valeur d'un bien dans le patrimoine est le dernier relevé de son compte, chez patrimoine.
//   GET  /snapshot                   les biens que l'appelant a le droit de voir
//   POST /actions                    { action } : modification
//   GET  /communes?q=                prix au m² des communes, par nom ou code INSEE
//   POST /estimate                   { accountId } : estime un bien et l'ajoute à son historique
//   POST /estimate-all               refait l'estimation de tous les biens (admin)
//   GET  /internal/properties        tous les biens (pour l'assistant)
//   POST /internal/account-deleted   { accountId } : oublie le bien de ce compte, ou le crédit relié (appel de patrimoine)

import type { Action } from "@cf/domain/actions";
import type { Account, Property } from "@cf/domain/types";
import { HttpError, SERVICES, callService, requireService, startService } from "@cf/service-kit";
import { openDb } from "./db";
import { communeByCode, searchCommunes } from "./dvf";
import { Immobilier } from "./service";

const immobilier = new Immobilier(openDb(), {
  legacy: async () => (await callService<{ properties: Property[] }>("patrimoine", "/internal/legacy-properties")).properties,
  accountsOf: async (caller) => (await callService<{ accounts: Account[] }>("patrimoine", "/snapshot", { caller })).accounts,
  commune: communeByCode,
  month: () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  },
});

const accountIdOf = (body: unknown): string => {
  const accountId = (body as { accountId?: unknown } | null)?.accountId;
  if (typeof accountId !== "string") throw new HttpError(400, "Compte manquant.");
  return accountId;
};

await startService({
  name: "immobilier",
  port: SERVICES.immobilier,
  routes: (app) => {
    app.get("/snapshot", async (req) => immobilier.snapshot(req.caller));
    app.post("/actions", async (req) => {
      const action = (req.body as { action?: Action } | null)?.action;
      if (!action?.type) throw new HttpError(400, "Action manquante.");
      await immobilier.run(req.caller, action);
      return { ok: true };
    });
    app.get("/communes", async (req) => ({ communes: await searchCommunes(String((req.query as { q?: string }).q ?? "")) }));
    app.post("/estimate", async (req) => immobilier.estimate(req.caller, accountIdOf(req.body)));
    app.post("/estimate-all", async (req) => immobilier.estimateAll(req.caller));
    app.get("/internal/properties", async (req) => {
      requireService(req.caller);
      return immobilier.snapshot(req.caller);
    });
    app.post("/internal/account-deleted", async (req) => {
      requireService(req.caller);
      await immobilier.accountDeleted(accountIdOf(req.body));
      return { ok: true };
    });
  },
});
