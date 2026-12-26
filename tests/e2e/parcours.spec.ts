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

test("un objectif suivi par un compte est enregistré", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("anne") })).newPage();
  await open(page, "/");
  const goals = page.getByRole("region", { name: "Objectifs d'épargne" });
  await goals.getByRole("button", { name: "Nouvel objectif" }).click();
  await goals.getByLabel("Nom").fill("Tour du monde");
  await goals.getByLabel("Montant visé").fill("100000");
  await goals.getByLabel("Suivre avec un compte").selectOption("av-anne");
  await savedBy(page, "noyau", () => goals.getByRole("button", { name: "Créer l'objectif" }).click());

  await page.reload();
  await expect(goals.getByRole("listitem").filter({ hasText: "Tour du monde" }).first()).toContainText("suivi avec Assurance-vie");
});
