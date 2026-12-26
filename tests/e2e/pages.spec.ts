// Chaque page s'ouvre sans erreur, et tient dans un écran de téléphone.
import { expect, test } from "@playwright/test";
import { PAGES, PROFILES, openAs } from "./outils";

for (const member of PROFILES) {
  for (const { path, title } of PAGES) {
    test(`${path} s'ouvre sans erreur (${member})`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
      await openAs(page, member, path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });

    test(`${path} ne déborde pas à 390 px (${member})`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openAs(page, member, path);
      await page.waitForLoadState("networkidle");
      // La page masque ce qui dépasse : on cherche donc les éléments coupés, sauf
      // dans les zones faites pour défiler et le décor.
      const cut = await page.evaluate(() => {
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
      expect(cut).toEqual([]);
    });
  }
}
