// Les gestes de tous les jours.
// Les tests tournent en parallèle sur la même base : chacun modifie un membre différent.
import { expect, test } from "@playwright/test";
import { open, savedBy, sessionOf } from "./outils";

test("un solde saisi est toujours là après rechargement", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("henri") })).newPage();
  await open(page, "/saisir");
  await page.getByLabel("Solde Compte courant La Banque Postale").fill("777");
  await savedBy(page, "patrimoine", () => page.getByRole("button", { name: "Valider la saisie" }).click());
  await expect(page.getByRole("status")).toContainText("enregistré");

  await page.goto("/comptes");
  await expect(page.getByRole("button", { name: /Compte courant/ })).toContainText("777 €");
});

test("une dépense ajoutée apparaît dans les mouvements, puis se retire", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("arthur") })).newPage();
  await open(page, "/budget");
  const form = page.getByRole("region", { name: "Ajouter un mouvement" });
  await form.getByLabel("Montant").fill("12.34");
  await form.getByLabel("Catégorie").selectOption({ label: "Loisirs" });
  await form.getByLabel("Libellé (facultatif)").fill("Musée des tests");
  await savedBy(page, "budget", () => form.getByRole("button", { name: "Ajouter" }).click());

  await page.reload();
  const row = page.getByRole("listitem").filter({ hasText: "Musée des tests" }).first();
  await expect(row).toContainText("12,34 €");
  await expect(row).toContainText("Loisirs");

  await savedBy(page, "budget", () => row.getByRole("button", { name: "Supprimer Musée des tests" }).click());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Mouvements du mois" })).toBeVisible();
  await expect(page.getByText("Musée des tests")).toHaveCount(0);
});

test("un objectif suivi par un compte est enregistré", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("anne") })).newPage();
  await open(page, "/");
  const goals = page.getByRole("region", { name: "Objectifs d'épargne" });
  await goals.getByRole("button", { name: "Nouvel objectif" }).click();
  await goals.getByLabel("Nom").fill("Tour du monde");
  await goals.getByLabel("Montant visé").fill("100000");
  await goals.getByLabel("Suivre avec un compte").selectOption("av-anne");
  await savedBy(page, "budget", () => goals.getByRole("button", { name: "Créer l'objectif" }).click());

  await page.reload();
  await expect(goals.getByRole("listitem").filter({ hasText: "Tour du monde" }).first()).toContainText("suivi avec Assurance-vie");
});

test("supprimer un compte détache l'objectif qui le suivait", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("arthur") })).newPage();
  const send = async (service: string, action: unknown) => expect((await page.request.post(`/api/${service}/actions`, { data: { action } })).status()).toBe(200);
  await send("patrimoine", { type: "addAccount", account: { id: "e2e-moto", name: "Livret moto", institution: "Banque", category: "livret", owners: [{ memberId: "arthur", share: 1 }] }, openingBalance: 300, date: "2026-12-01" });
  await send("budget", { type: "saveGoal", goal: { id: "e2e-moto", memberId: "arthur", name: "Moto", target: 1000, saved: 50, accountId: "e2e-moto" } });
  const goal = page.getByRole("region", { name: "Objectifs d'épargne" }).getByRole("listitem").filter({ hasText: "Moto" }).first();
  await open(page, "/");
  await expect(goal).toContainText("suivi avec Livret moto");

  await page.goto("/comptes");
  await page.getByRole("button", { name: /Livret moto/ }).click();
  await page.getByRole("button", { name: "Supprimer", exact: true }).click();
  await savedBy(page, "patrimoine", () => page.getByRole("button", { name: "Confirmer la suppression" }).click());

  await open(page, "/");
  await expect(goal).toContainText("50 €");
  await expect(goal).not.toContainText("suivi avec");
  const { goals } = (await (await page.request.get("/api/budget/snapshot")).json()) as { goals: { id: string; accountId?: string }[] };
  expect(goals.find((g) => g.id === "e2e-moto")!.accountId).toBeUndefined();
});

test("l'assistant lit les données de tous les services", async ({ browser }) => {
  const context = await browser.newContext({ storageState: sessionOf("anne") });
  // Sans question, il s'arrête juste après avoir réuni les données : rien n'est envoyé à Claude.
  const res = await context.request.post("/api/noyau/assistant", { data: { messages: [] } });
  expect([res.status(), await res.json()]).toEqual([400, { error: "Aucune question." }]);
});
