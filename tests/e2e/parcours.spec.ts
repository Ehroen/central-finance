// Les gestes de tous les jours, et ce que chacun a le droit de voir.
// Les tests tournent en parallèle sur la même base : chacun modifie un membre différent.
import { expect, test } from "@playwright/test";
import { openAs, savedBy } from "./outils";

test("un solde saisi est toujours là après rechargement", async ({ page }) => {
  await openAs(page, "henri", "/saisir");
  await page.getByLabel("Solde Compte courant La Banque Postale").fill("777");
  await savedBy(page, "patrimoine", () => page.getByRole("button", { name: "Valider la saisie" }).click());
  await expect(page.getByRole("status")).toContainText("enregistré");

  await page.goto("/comptes");
  await expect(page.getByRole("button", { name: /Compte courant/ })).toContainText("777 €");
});

test("une dépense ajoutée apparaît dans les mouvements, puis se retire", async ({ page }) => {
  await openAs(page, "arthur", "/budget");
  const form = page.getByRole("region", { name: "Ajouter un mouvement" });
  await form.getByLabel("Montant").fill("12.34");
  await form.getByLabel("Catégorie").selectOption({ label: "Loisirs" });
  await form.getByLabel("Libellé (facultatif)").fill("Musée des tests");
  await savedBy(page, "noyau", () => form.getByRole("button", { name: "Ajouter" }).click());

  await page.reload();
  const row = page.getByRole("listitem").filter({ hasText: "Musée des tests" }).first();
  await expect(row).toContainText("12,34 €");
  await expect(row).toContainText("Loisirs");

  await savedBy(page, "noyau", () => row.getByRole("button", { name: "Supprimer Musée des tests" }).click());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Mouvements du mois" })).toBeVisible();
  await expect(page.getByText("Musée des tests")).toHaveCount(0);
});

test("un objectif suivi par un compte est enregistré", async ({ page }) => {
  await openAs(page, "jackie", "/");
  const goals = page.getByRole("region", { name: "Objectifs d'épargne" });
  await goals.getByRole("button", { name: "Nouvel objectif" }).click();
  await goals.getByLabel("Nom").fill("Tour du monde");
  await goals.getByLabel("Montant visé").fill("100000");
  await goals.getByLabel("Suivre avec un compte").selectOption("av-jackie");
  await savedBy(page, "noyau", () => goals.getByRole("button", { name: "Créer l'objectif" }).click());

  await page.reload();
  await expect(goals.getByRole("listitem").filter({ hasText: "Tour du monde" }).first()).toContainText("suivi avec Assurance-vie");
});

test("un membre ne voit pas les comptes des autres", async ({ page }) => {
  await openAs(page, "matthieu", "/comptes");
  await expect(page.getByText("Bourse Direct")).toBeVisible();
  await expect(page.getByRole("group", { name: "Périmètre" })).toBeVisible();

  const other = await page.context().newPage();
  await openAs(other, "anne", "/comptes");
  await expect(other.getByText("6 comptes")).toBeVisible();
  await expect(other.getByText("Bourse Direct")).toHaveCount(0);
  await expect(other.getByRole("group", { name: "Périmètre" })).toHaveCount(0);
});

test("les services refusent à un membre les données des autres", async ({ request }) => {
  const headers = { "x-cf-member": "anne" };
  const { accounts } = (await (await request.get("/api/patrimoine/snapshot", { headers })).json()) as { accounts: { owners: { memberId: string }[] }[] };
  expect(accounts).toHaveLength(6);
  expect(accounts.every((a) => a.owners.some((o) => o.memberId === "anne"))).toBe(true);

  const forbidden = [
    ["patrimoine", { type: "saveStatements", date: "2026-12-01", entries: [{ accountId: "cc-matthieu", balance: 0 }] }],
    ["patrimoine", { type: "deleteAccount", accountId: "pea-matthieu" }],
    ["noyau", { type: "deleteTransaction", id: "t1" }],
    ["noyau", { type: "updateMember", memberId: "anne", patch: { role: "admin" } }],
    ["noyau", { type: "resetDemo" }],
  ] as const;
  for (const [service, action] of forbidden) {
    expect((await request.post(`/api/${service}/actions`, { headers, data: { action } })).status(), action.type).toBe(403);
  }
  expect((await request.get("/api/noyau/snapshot")).status(), "sans membre").toBe(401);
});
