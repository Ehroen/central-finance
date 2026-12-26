// Service budget : dépenses par catégorie, plafonds, mouvements, abonnements, objectifs.
//   GET  /snapshot                   ce que l'appelant a le droit de voir
//   POST /actions                    { action } : modification
//   GET  /internal/budget            tout le budget (pour l'assistant)
//   POST /internal/account-deleted   { accountId } : détache les objectifs qui suivent ce compte (appel de patrimoine)

import type { Action } from "@cf/domain/actions";
import type { BudgetData, Member } from "@cf/domain/types";
import { HttpError, SERVICES, callService, requireService, startService } from "@cf/service-kit";
import { openDb } from "./db";
import { Budget } from "./service";

const budget = new Budget(openDb(), async () => {
  const [old, { members }] = await Promise.all([
    callService<{ budget: BudgetData; demo: boolean }>("noyau", "/internal/legacy-budget"),
    callService<{ members: Member[] }>("identite", "/internal/members"),
  ]);
  return { ...old, members: members.map((m) => m.id) };
});

await startService({
  name: "budget",
  port: SERVICES.budget,
  routes: (app) => {
    app.get("/snapshot", async (req) => budget.snapshot(req.caller));
    app.post("/actions", async (req) => {
      const action = (req.body as { action?: Action } | null)?.action;
      if (!action?.type) throw new HttpError(400, "Action manquante.");
      await budget.run(req.caller, action);
      return { ok: true };
    });
    app.get("/internal/budget", async (req) => {
      requireService(req.caller);
      return budget.snapshot(req.caller);
    });
    app.post("/internal/account-deleted", async (req) => {
      requireService(req.caller);
      const accountId = (req.body as { accountId?: unknown } | null)?.accountId;
      if (typeof accountId !== "string") throw new HttpError(400, "Compte manquant.");
      await budget.accountDeleted(accountId);
      return { ok: true };
    });
  },
});
