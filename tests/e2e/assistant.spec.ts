// « Poser une question » : du bouton jusqu'au journal, avec un faux Claude (faux-claude.mjs).
import { expect, test } from "@playwright/test";
import { cutElements, open, sessionOf } from "./outils";

test("une question reçoit une réponse sur ses seuls comptes, puis l'admin la relit", async ({ browser }) => {
  const question = "Combien j'ai en tout, moi Anne ?";
  const anne = await (await browser.newContext({ storageState: sessionOf("anne") })).newPage();
  await open(anne, "/pistes");
  await anne.getByRole("button", { name: "Poser une question" }).click();
  const panel = anne.getByRole("dialog", { name: "Poser une question" });
  await expect(panel).toContainText("L'administrateur du foyer peut relire les questions posées.");
  await panel.getByLabel("Ta question").fill(question);
  await panel.getByRole("button", { name: "Envoyer" }).click();
  // Le faux Claude a demandé tout le foyer : l'outil l'a ramené aux comptes d'Anne.
  const answer = panel.getByText(/^Pour Anne, le patrimoine net est de \d+ euros\.$/);
  await expect(answer).toBeVisible();
  const text = (await answer.textContent())!;

  const matthieu = await (await browser.newContext({ storageState: sessionOf("matthieu"), viewport: { width: 390, height: 844 } })).newPage();
  await open(matthieu, "/foyer");
  await matthieu.getByRole("link", { name: "Questions posées" }).click();
  await expect(matthieu.getByRole("heading", { level: 1 })).toHaveText("Questions posées");
  const entry = matthieu.getByRole("listitem").filter({ hasText: question });
  await expect(entry).toContainText("Anne");
  await expect(entry).toContainText(text);
  expect(await cutElements(matthieu)).toEqual([]);
});

test("le journal est réservé à l'admin", async ({ browser }) => {
  const context = await browser.newContext({ storageState: sessionOf("anne") });
  expect((await context.request.get("/api/assistant/questions")).status()).toBe(403);
  const page = await context.newPage();
  await open(page, "/foyer");
  await expect(page.getByRole("link", { name: "Questions posées" })).toHaveCount(0);
  await open(page, "/foyer/questions");
  await expect(page.getByText("Seul l'administrateur du foyer peut lire cette page.")).toBeVisible();
});
