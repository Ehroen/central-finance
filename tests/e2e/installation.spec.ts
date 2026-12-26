// Le tout premier lancement, sur une base vide : compte administrateur, foyer vide,
// données de démonstration, invitations. Les sessions ouvertes servent aux autres tests.
import { expect, test } from "@playwright/test";
import { INVITED, PAGES, PASSWORD, collectErrors, cutElements, emailOf, open, sessionOf, signIn } from "./outils";

test.describe.configure({ mode: "serial", retries: 0 });
const passwords: Record<string, string> = {};

test("créer le compte administrateur, puis un foyer vide", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/connexion");
  await expect(page.getByRole("heading", { name: "Créer le compte administrateur" })).toBeVisible();
  expect(await cutElements(page)).toEqual([]);
  await page.getByLabel("Prénom").fill("Matthieu");
  await page.getByLabel("E-mail").fill(emailOf("matthieu"));
  await page.getByLabel("Mot de passe", { exact: false }).first().fill(PASSWORD);
  await page.getByLabel("Mot de passe, encore une fois").fill("autre chose");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("pas identiques");
  await page.getByLabel("Mot de passe, encore une fois").fill(PASSWORD);
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await expect(page.getByRole("heading", { name: "Par quoi commencer ?" })).toBeVisible();
  expect(await cutElements(page)).toEqual([]);
  await page.getByRole("button", { name: /Commencer avec un foyer vide/ }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("0 €");
  // Sans aucune donnée, chaque page s'ouvre quand même.
  for (const { path } of PAGES) {
    await open(page, path);
    expect(await cutElements(page), path).toEqual([]);
  }
  expect(errors.filter((e) => !e.includes("401"))).toEqual([]);
  await page.context().storageState({ path: sessionOf("matthieu") });
});

test("charger la démonstration et inviter les membres", async ({ browser }) => {
  const page = await (await browser.newContext({ storageState: sessionOf("matthieu") })).newPage();
  await open(page, "/foyer");
  await page.getByRole("button", { name: "Charger les données de démonstration" }).click();
  await page.getByRole("button", { name: /Confirmer/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("970 850 €");

  await open(page, "/foyer");
  for (const member of INVITED) {
    const name = member[0].toUpperCase() + member.slice(1);
    const card = page.getByRole("region", { name, exact: true });
    await card.getByRole("button", { name: `Inviter ${name}` }).click();
    await card.getByLabel(`E-mail de ${name}`).fill(emailOf(member));
    await card.getByRole("button", { name: "Créer son compte" }).click();
    const given = card.getByRole("status");
    await expect(given).toContainText("Mot de passe provisoire");
    passwords[member] = (await given.textContent())!.match(/[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}/)![0];
    await expect(card).toContainText("n'a pas encore choisi son mot de passe");
  }
});

for (const member of INVITED) {
  test(`première connexion de ${member} : choisir son mot de passe`, async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signIn(page, emailOf(member), passwords[member]);
    await expect(page.getByRole("heading", { name: "Choisis ton mot de passe" })).toBeVisible();
    // Le provisoire ne donne accès à rien d'autre, même en appelant les services directement.
    expect((await page.request.get("/api/patrimoine/snapshot")).status()).toBe(403);
    await page.goto("/comptes");
    await expect(page).toHaveURL("/connexion");

    await page.getByLabel("Mot de passe actuel").fill(passwords[member]);
    await page.getByLabel(/^Nouveau mot de passe(?!, encore)/).fill(PASSWORD);
    await page.getByLabel("Nouveau mot de passe, encore une fois").fill(PASSWORD);
    await page.getByRole("button", { name: "Enregistrer et entrer" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("€");
    await context.storageState({ path: sessionOf(member) });
  });
}
