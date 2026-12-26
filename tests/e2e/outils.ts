import { expect, type Page } from "@playwright/test";
import path from "node:path";

export const PAGES = [
  { path: "/", title: /^Bonjour / },
  { path: "/budget", title: "Budget" },
  { path: "/comptes", title: "Comptes" },
  { path: "/immobilier", title: "Immobilier" },
  { path: "/saisir", title: "Saisie du mois" },
  { path: "/pistes", title: /Pistes/ },
  { path: "/foyer", title: /Foyer|Mon profil/ },
  { path: "/foyer/questions", title: "Questions posées" },
];

export const PASSWORD = "phrase-de-test-assez-longue";
export const emailOf = (member: string) => `${member}@test.fr`;

/** Les membres qui reçoivent une invitation (Matthieu crée le foyer, Marguerite n'a pas de compte). */
export const INVITED = ["anne", "arthur", "jackie", "henri"];

/** Session gardée par le test d'installation, à donner à test.use({ storageState }). */
export const sessionOf = (member: string) => path.join(process.env.CF_E2E_DATA_DIR!, "sessions", `${member}.json`);

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/connexion");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

export async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** La carte « Patrimoine net » de l'accueil. */
export const netWorth = (page: Page) => page.getByRole("region", { name: /^Patrimoine net/ });

/** Note les erreurs de la page : exceptions, console, réponses en erreur. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  return errors;
}

/**
 * Ce qui dépasse à droite ou à gauche de l'écran. La page masque ce qui déborde : on cherche
 * donc les éléments coupés, sauf dans les zones faites pour défiler et le décor.
 */
export function cutElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const clipped = (el: Element): boolean => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== "visible") return true;
      }
      return false;
    };
    return [...document.body.querySelectorAll("*")]
      .filter((el) => !el.closest("[aria-hidden=true]") && !el.closest("script,style,template"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1 && (r.right > innerWidth + 1 || r.left < -1) && !clipped(el);
      })
      .map((el) => `<${el.tagName.toLowerCase()}> ${(el.textContent ?? "").trim().slice(0, 40)} (${Math.round(el.getBoundingClientRect().right)} px)`);
  });
}

/** Fait un geste et attend que le service ait enregistré la modification. */
export async function savedBy(page: Page, service: "identite" | "patrimoine" | "budget" | "immobilier", gesture: () => Promise<void>) {
  const response = page.waitForResponse((r) => r.url().endsWith(`/api/${service}/actions`));
  await gesture();
  expect((await response).status()).toBe(200);
}
