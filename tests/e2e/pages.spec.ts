// Chaque page s'ouvre sans erreur, et tient dans un écran de téléphone.
import { expect, test } from "@playwright/test";
import { PAGES, collectErrors, cutElements, open, sessionOf } from "./outils";

// Un admin et un membre : ils ne voient pas les mêmes écrans.
for (const member of ["matthieu", "anne"]) {
  test.describe(member, () => {
    test.use({ storageState: async ({}, use) => use(sessionOf(member)) });

    for (const { path, title } of PAGES) {
      test(`${path} s'ouvre sans erreur`, async ({ page }) => {
        const errors = collectErrors(page);
        await open(page, path);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
        await page.waitForLoadState("networkidle");
        expect(errors).toEqual([]);
      });

      test(`${path} ne déborde pas à 390 px`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await open(page, path);
        await page.waitForLoadState("networkidle");
        expect(await cutElements(page)).toEqual([]);
      });
    }
  });
}
