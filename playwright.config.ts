// Tests de bout en bout : npm run e2e (construit le site puis lance ces tests).
// Playwright démarre lui-même le site et les services sur leurs ports habituels,
// avec une base jetable : il refuse de démarrer si « npm run dev » tourne déjà.

import { defineConfig, devices } from "@playwright/test";
import { cpSync, rmSync } from "node:fs";
import path from "node:path";

// Base jetable, vidée une fois par lancement (ce fichier est relu par chaque processus de test).
if (!process.env.CF_E2E_DATA_DIR) {
  process.env.CF_E2E_DATA_DIR = path.join(__dirname, "tests/e2e/.data");
  rmSync(process.env.CF_E2E_DATA_DIR, { recursive: true, force: true });
  // Quelques prix d'avance : les tests ne dépendent ni d'internet ni du prochain millésime.
  cpSync(path.join(__dirname, "tests/e2e/prix-communes.json"), path.join(process.env.CF_E2E_DATA_DIR, "cache/prix-communes-2026.json"));
}

const env = {
  CF_DATA_DIR: process.env.CF_E2E_DATA_DIR,
  // Un jeton à part : même si un vrai service tournait encore, les tests ne pourraient pas y écrire.
  CF_INTERNAL_TOKEN: "tests-de-bout-en-bout",
  // Un faux Claude, sur cet ordinateur : les tests n'envoient rien et ne coûtent rien.
  ANTHROPIC_BASE_URL: "http://127.0.0.1:4019",
  ANTHROPIC_API_KEY: "faux",
};
const server = (workspace: string, url: string) => ({ command: `npm run start -w @cf/${workspace}`, url, env, reuseExistingServer: false, timeout: 60_000 });

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3000", locale: "fr-FR", timezoneId: "Europe/Paris", trace: "retain-on-failure" },
  projects: [
    // D'abord le premier lancement : il crée les comptes dont les autres tests se servent.
    { name: "installation", testMatch: "installation.spec.ts" },
    { name: "site", testIgnore: "installation.spec.ts", dependencies: ["installation"] },
  ],
  webServer: [
    { command: "node tests/e2e/faux-claude.mjs", url: "http://127.0.0.1:4019/health", reuseExistingServer: false },
    server("identite", "http://127.0.0.1:4001/health"),
    server("patrimoine", "http://127.0.0.1:4002/health"),
    server("budget", "http://127.0.0.1:4003/health"),
    server("immobilier", "http://127.0.0.1:4004/health"),
    server("conseil", "http://127.0.0.1:4005/health"),
    server("assistant", "http://127.0.0.1:4006/health"),
    server("gateway", "http://127.0.0.1:4000/api/health"),
    server("web", "http://localhost:3000"),
  ],
});
