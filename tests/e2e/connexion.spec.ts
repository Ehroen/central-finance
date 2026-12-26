// Se connecter, se déconnecter, et ne rien pouvoir lire ni modifier chez les autres.
import { expect, test } from "@playwright/test";
import { emailOf, netWorth, open, PAGES, PASSWORD, sessionOf, signIn } from "./outils";

const as = (member: string) => ({ storageState: async ({}, use: (v: string) => Promise<void>) => use(sessionOf(member)) });

test.describe("sans session", () => {
  test("toute page mène à la connexion", async ({ page }) => {
    for (const { path } of PAGES) {
      await page.goto(path);
      await expect(page).toHaveURL("/connexion");
      await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();
    }
  });

  test("toute route répond 401, même avec des en-têtes forgés", async ({ request }) => {
    const headers = { "x-cf-member": "matthieu", "x-cf-role": "admin", "x-cf-internal-token": "dev-interne", cookie: "cf_session=" + "a".repeat(43) };
    for (const path of ["identite/me", "identite/members", "identite/internal/members", "patrimoine/snapshot", "patrimoine/internal/accounts", "budget/snapshot", "budget/internal/budget", "immobilier/snapshot", "immobilier/communes?q=lyon", "immobilier/internal/properties", "conseil/snapshot", "conseil/pistes", "noyau/internal/legacy-members", "inconnu"]) {
      expect((await request.get(`/api/${path}`)).status(), path).toBe(401);
      expect((await request.get(`/api/${path}`, { headers })).status(), `${path} forgé`).toBe(401);
    }
    for (const path of ["identite/actions", "identite/invitations", "identite/password", "identite/logout", "patrimoine/actions", "budget/actions", "immobilier/actions", "immobilier/estimate", "immobilier/estimate-all", "conseil/taux", "conseil/taux/supprimer", "conseil/seuils", "noyau/assistant"]) {
      expect((await request.post(`/api/${path}`, { headers, data: { action: { type: "resetDemo" } } })).status(), path).toBe(401);
    }
    expect((await request.post("/api/identite/setup", { data: { name: "X", email: "x@test.fr", password: PASSWORD } })).status(), "déjà installé").toBe(409);
  });

  test("mauvais mot de passe, puis connexion, puis déconnexion", async ({ page, context }) => {
    await signIn(page, emailOf("henri"), "pas le bon");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("E-mail ou mot de passe incorrect.");
    await page.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL("/");
    await expect(netWorth(page)).toContainText("€");

    const cookie = (await context.cookies()).find((c) => c.name === "cf_session")!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
    await page.getByRole("complementary").getByRole("button", { name: "Se déconnecter" }).click();
    await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();
    // L'ancien cookie, même recopié, ne sert plus à rien.
    expect((await page.request.get("/api/identite/me", { headers: { cookie: `cf_session=${cookie.value}` } })).status()).toBe(401);
  });

  test("5 essais ratés bloquent l'adresse", async ({ request }) => {
    const attempt = () => request.post("/api/identite/login", { data: { email: "inconnu@test.fr", password: "x" } });
    for (let i = 0; i < 5; i++) expect((await attempt()).status()).toBe(401);
    const blocked = await attempt();
    expect(blocked.status()).toBe(429);
    expect(((await blocked.json()) as { error: string }).error).toContain("Réessaie dans 15 minutes");
  });
});

test.describe("Anne", () => {
  test.use(as("anne"));

  test("ne voit pas les comptes des autres", async ({ page }) => {
    await open(page, "/comptes");
    await expect(page.getByText("6 comptes")).toBeVisible();
    await expect(page.getByText("Bourse Direct")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Périmètre" })).toHaveCount(0);
  });

  test("ne peut ni lire ni modifier ce qui est aux autres, même en forgeant ses requêtes", async ({ page }) => {
    const headers = { "x-cf-member": "matthieu", "x-cf-role": "admin" };
    const get = async <T>(path: string) => (await (await page.request.get(`/api/${path}`, { headers })).json()) as T;
    const { accounts } = await get<{ accounts: { owners: { memberId: string }[] }[] }>("patrimoine/snapshot");
    expect(accounts).toHaveLength(6);
    expect(accounts.every((a) => a.owners.some((o) => o.memberId === "anne"))).toBe(true);
    const budget = await get<{ transactions: { memberId: string }[] }>("budget/snapshot");
    expect(budget.transactions.every((t) => t.memberId === "anne")).toBe(true);
    const { properties } = await get<{ properties: { accountId: string }[] }>("immobilier/snapshot");
    expect(properties.map((p) => p.accountId)).toEqual(["rp"]);
    const { pistes } = await get<{ pistes: { memberId: string }[] }>("conseil/pistes");
    expect(pistes.length).toBeGreaterThan(0);
    expect(pistes.every((p) => p.memberId === "anne")).toBe(true);
    const { members, logins } = await get<{ members: { id: string; monthlyIncome: number }[]; logins: unknown[] }>("identite/members");
    expect(members.find((m) => m.id === "matthieu")!.monthlyIncome).toBe(0);
    expect(logins).toHaveLength(1);

    const forbidden = [
      ["patrimoine", { type: "saveStatements", date: "2026-12-01", entries: [{ accountId: "cc-matthieu", balance: 0 }] }],
      ["patrimoine", { type: "deleteAccount", accountId: "pea-matthieu" }],
      ["immobilier", { type: "saveProperty", accountId: "locatif", property: { kind: "maison", communeName: "X", surface: 1, condition: "correct", outdoor: false, poorEnergy: false } }],
      ["immobilier", { type: "resetDemo" }],
      ["budget", { type: "deleteTransaction", id: "t1" }],
      ["budget", { type: "resetDemo" }],
      // Écraser le mouvement d'un autre en reprenant son identifiant.
      ["budget", { type: "addTransaction", transaction: { id: "t1", memberId: "anne", date: "2026-12-01", amount: 1, type: "depense", category: "autres", label: "" } }],
      ["identite", { type: "updateMember", memberId: "anne", patch: { role: "admin" } }],
      ["identite", { type: "updateMember", memberId: "matthieu", patch: { monthlyIncome: 1 } }],
      ["identite", { type: "startEmpty", memberId: "anne" }],
    ] as const;
    for (const [service, action] of forbidden) {
      expect((await page.request.post(`/api/${service}/actions`, { headers, data: { action } })).status(), action.type).toBe(403);
    }
    // Prendre le compte d'un autre en reprenant son identifiant.
    const steal = { type: "addAccount", account: { id: "cc-matthieu", name: "X", institution: "", category: "courant", owners: [{ memberId: "anne", share: 1 }] }, openingBalance: 0, date: "2026-12-01" };
    expect((await page.request.post("/api/patrimoine/actions", { headers, data: { action: steal } })).status()).toBe(409);
    expect((await page.request.post("/api/immobilier/estimate", { headers, data: { accountId: "locatif" } })).status()).toBe(403);
    expect((await page.request.post("/api/immobilier/estimate-all", { headers, data: {} })).status()).toBe(403);
    for (const path of ["taux", "taux/supprimer", "seuils"]) expect((await page.request.post(`/api/conseil/${path}`, { headers, data: { from: "2026-08-01", idleMin: 1 } })).status(), path).toBe(403);
    expect((await page.request.post("/api/immobilier/internal/account-deleted", { headers, data: { accountId: "locatif" } })).status()).toBe(404);
    expect((await page.request.post("/api/budget/internal/account-deleted", { headers, data: { accountId: "la-matthieu" } })).status()).toBe(404);
    expect((await page.request.post("/api/identite/invitations", { headers, data: { memberId: "matthieu", email: "a@test.fr" } })).status()).toBe(403);
  });
});

test.describe("Matthieu", () => {
  test.use(as("matthieu"));

  test("voit tout le foyer et choisit le périmètre", async ({ page }) => {
    await open(page, "/comptes");
    await expect(page.getByText("Bourse Direct")).toBeVisible();
    await page.getByRole("group", { name: "Périmètre" }).getByRole("button", { name: "Henri" }).click();
    await expect(page.getByText("Bourse Direct")).toHaveCount(0);
  });
});

test.describe("Jackie", () => {
  test.use({ storageState: undefined });

  test("change son mot de passe depuis « Mon compte »", async ({ page }) => {
    await signIn(page, emailOf("jackie"), PASSWORD);
    await expect(page).toHaveURL("/");
    // Elle remet le même mot de passe après coup, pour ne pas gêner les autres tests ni une relance.
    for (const [current, next] of [[PASSWORD, `${PASSWORD}-2`], [`${PASSWORD}-2`, PASSWORD]]) {
      await open(page, "/foyer");
      const account = page.getByRole("region", { name: "Mon compte" });
      await account.getByRole("button", { name: "Changer mon mot de passe" }).click();
      await account.getByLabel("Mot de passe actuel").fill(current);
      await account.getByLabel(/^Nouveau mot de passe(?!, encore)/).fill(next);
      await account.getByLabel("Nouveau mot de passe, encore une fois").fill(next);
      await account.getByRole("button", { name: "Changer le mot de passe" }).click();
      await expect(account.getByRole("status")).toContainText("Mot de passe changé");
    }
  });
});
