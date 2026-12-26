import { expect, type Page } from "@playwright/test";

export const PAGES = [
  { path: "/", title: /€/ },
  { path: "/budget", title: "Budget" },
  { path: "/comptes", title: "Comptes" },
  { path: "/immobilier", title: "Immobilier" },
  { path: "/saisir", title: "Saisie du mois" },
  { path: "/pistes", title: /Pistes/ },
  { path: "/foyer", title: /Foyer|Mon profil/ },
];

/** Un admin et un membre : ils ne voient pas les mêmes écrans. */
export const PROFILES = ["matthieu", "anne"];

/** Ouvre une page en étant « connecté » (encore simulé : le profil est gardé dans le navigateur). */
export async function openAs(page: Page, member: string, path: string) {
  await page.addInitScript((id) => localStorage.setItem("central-finance:user:v1", id), member);
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Fait un geste et attend que les services aient enregistré la modification. */
export async function savedBy(page: Page, service: "patrimoine" | "noyau", gesture: () => Promise<void>) {
  const response = page.waitForResponse((r) => r.url().endsWith(`/api/${service}/actions`));
  await gesture();
  expect((await response).status()).toBe(200);
}
