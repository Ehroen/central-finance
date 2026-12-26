// Taux des livrets et pistes. En série : ces tests changent des réglages communs à tout le foyer.
import { expect, test, type Page } from "@playwright/test";
import { cutElements, open, sessionOf } from "./outils";

test.describe.configure({ mode: "serial" });
test.use({ storageState: async ({}, use) => use(sessionOf("matthieu")) });

const settings = (page: Page) => page.getByRole("region", { name: "Taux des livrets" });
const parisDay = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

test("un taux changé dans Foyer se voit partout, puis se retire", async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/foyer");
  await settings(page).getByRole("button", { name: "Saisir de nouveaux taux" }).click();
  await settings(page).getByLabel("À partir du").fill(parisDay());
  const livretA = settings(page).getByRole("group", { name: "Livret A" });
  await expect(livretA.getByLabel("Taux")).toHaveValue("1.7");
  await livretA.getByLabel("Taux").fill("3.25");
  await livretA.getByLabel("Plafond").fill("30000");
  expect(await cutElements(page)).toEqual([]);
  await settings(page).getByRole("button", { name: "Enregistrer les taux" }).click();
  await expect(settings(page).getByRole("listitem").first()).toContainText("en vigueurLivret A 3,25 % (30 000 €)");

  // Les pistes, les jauges et le détail d'un compte, chez l'admin…
  await open(page, "/pistes");
  await expect(page.getByRole("region", { name: "Taux utilisés" })).toContainText("3,25 %");
  await expect(page.getByRole("article").filter({ hasText: "dorment chez Matthieu" })).toContainText("Sur un livret à 3,25 %");
  await open(page, "/comptes");
  await page.getByRole("button", { name: /Livret A La Banque Postale.*Matthieu/ }).first().click();
  await expect(page.getByText("Livret A à 3,25 %")).toBeVisible();
  // … et chez un autre membre.
  const anne = await (await browser.newContext({ storageState: sessionOf("anne") })).newPage();
  await open(anne, "/");
  await expect(anne.getByRole("region", { name: "Enveloppes et plafonds" })).toContainText("Boursorama · 3,25 %");

  await open(page, "/foyer");
  await settings(page).getByRole("button", { name: /^Retirer les taux/ }).first().click();
  await expect(settings(page).getByRole("listitem")).toHaveCount(1);
  await expect(settings(page).getByRole("listitem")).toContainText("Livret A 1,7 % (22 950 €)");
});

test("un taux annoncé attend son jour", async ({ page }) => {
  await open(page, "/foyer");
  await settings(page).getByRole("button", { name: "Saisir de nouveaux taux" }).click();
  await settings(page).getByLabel("À partir du").fill(parisDay(40));
  await settings(page).getByRole("group", { name: "LEP" }).getByLabel("Taux").fill("4");
  await settings(page).getByRole("button", { name: "Enregistrer les taux" }).click();
  await expect(settings(page).getByRole("listitem").first()).toContainText("à venir");
  await open(page, "/pistes");
  const rates = page.getByRole("region", { name: "Taux utilisés" });
  await expect(rates).toContainText("LEP2,5 %");
  await expect(rates).toContainText("LEP 4,0 %");
  await open(page, "/foyer");
  await settings(page).getByRole("button", { name: /^Retirer les taux/ }).click();
  await expect(settings(page).getByRole("listitem")).toHaveCount(1);
});

test("changer un seuil change les pistes ; elles suivent aussi les saisies", async ({ page }) => {
  const idle = page.getByRole("article").filter({ hasText: "dorment chez Matthieu" });
  await open(page, "/pistes");
  await expect(idle).toHaveCount(1);

  await open(page, "/foyer");
  await settings(page).getByText("Seuils des pistes").click();
  const field = settings(page).getByLabel("Argent qui dort : à partir de");
  await field.fill("50000");
  await settings(page).getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(settings(page).getByRole("status")).toContainText("Seuils enregistrés");
  await page.getByRole("link", { name: "Pistes" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Pistes" })).toBeVisible();
  await expect(idle).toHaveCount(0);

  await open(page, "/foyer");
  await settings(page).getByText("Seuils des pistes").click();
  await settings(page).getByRole("button", { name: "Remettre les valeurs d'origine" }).click();
  await expect(field).toHaveValue("1000");
  await settings(page).getByRole("button", { name: "Enregistrer les seuils" }).click();
  await expect(settings(page).getByRole("status")).toContainText("Seuils enregistrés");

  // Sans recharger la page : un nouveau réglage du membre refait ses pistes.
  const card = page.getByRole("region", { name: /^Matthieu/ }).first();
  const threshold = card.getByLabel("Seuil du compte courant");
  const before = await threshold.inputValue();
  await threshold.fill("12000");
  await page.getByRole("link", { name: "Pistes" }).first().click();
  await expect(idle).toHaveCount(0);
  await page.getByRole("link", { name: "Foyer" }).first().click();
  await threshold.fill(before);
  await page.getByRole("link", { name: "Pistes" }).first().click();
  await expect(idle).toBeVisible();
});
