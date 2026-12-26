// La page Immobilier, de l'ajout d'un bien à sa suppression.
import { expect, test } from "@playwright/test";
import { cutElements, open, savedBy, sessionOf } from "./outils";

test("ajouter, modifier, estimer puis supprimer un bien", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("arthur") })).newPage();
  const estimated = async (gesture: () => Promise<void>) => {
    const response = page.waitForResponse((r) => r.url().endsWith("/api/immobilier/estimate"));
    await gesture();
    expect((await response).status()).toBe(200);
  };
  const name = `Studio ${Date.now()}`;
  const card = page.getByRole("region", { name });
  await open(page, "/immobilier");
  await page.getByRole("button", { name: "Ajouter un bien" }).click();
  await page.getByLabel("Nom du bien").fill(name);
  await page.getByLabel("Commune").fill("caluire");
  await page.getByRole("option", { name: /Caluire-et-Cuire/ }).click();
  await page.getByLabel("Surface habitable (m²)").fill("30");
  await expect(page.getByRole("complementary").getByText("118 000 €", { exact: true })).toBeVisible();
  await estimated(() => page.getByRole("button", { name: "Ajouter le bien" }).click());

  // Le service a gardé le bien, son estimation et sa valeur.
  await page.reload();
  await expect(card).toContainText("Appartement · 30 m² · Caluire-et-Cuire · Bon état");
  await expect(card).toContainText("Estimation 106 000 € à 130 000 €");
  await expect(card.locator("header")).toContainText("118 000 €");

  await card.getByRole("button", { name: "Modifier" }).click();
  await page.getByLabel("Surface habitable (m²)").fill("40");
  await estimated(() => page.getByRole("button", { name: "Enregistrer" }).click());
  await expect(card).toContainText("Estimation 141 000 € à 173 000 €");
  await expect(card.locator("header")).toContainText("118 000 €");
  await savedBy(page, "patrimoine", () => card.getByRole("button", { name: "Retenir 157 000 € comme valeur" }).click());
  await page.reload();
  await expect(card.locator("header")).toContainText("157 000 €");
  await estimated(() => card.getByRole("button", { name: "Mettre à jour l'estimation" }).click());

  const mine = async () => ((await (await page.request.get("/api/immobilier/snapshot")).json()) as { properties: unknown[] }).properties;
  const before = (await mine()).length;
  await card.getByRole("button", { name: "Supprimer" }).click();
  await savedBy(page, "patrimoine", () => card.getByRole("button", { name: "Confirmer la suppression" }).click());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Immobilier" })).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(await mine(), "le bien part avec son compte").toHaveLength(before - 1);
});

test("l'historique des estimations s'affiche, et l'admin peut tout réestimer", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("matthieu"), viewport: { width: 390, height: 844 } })).newPage();
  await open(page, "/immobilier");
  const home = page.getByRole("region", { name: "Résidence principale" });
  await page.getByRole("button", { name: "Réestimer tous les biens" }).click();
  await expect(home).toContainText("Estimation 464 000 € à 568 000 €");
  await expect(page.getByRole("region", { name: "Appartement locatif, Lyon" })).toContainText("Estimation 161 000 € à 197 000 €");

  await home.getByText("Historique des estimations (3)").click();
  await expect(home.getByRole("row")).toHaveCount(4);
  await expect(home.getByRole("row", { name: /mars 2026/i })).toContainText("536 000 €");
  await expect(home.getByRole("row", { name: /août 2026/i })).toContainText("10 000 €");
  expect(await cutElements(page)).toEqual([]);
});
