// Dépannage : l'administrateur a oublié son mot de passe. À lancer sur l'ordinateur
// qui fait tourner l'application :  npm run mot-de-passe -- adresse@mail.fr
// Donne un mot de passe provisoire et ferme les sessions ouvertes.

import { Identite, openDb } from "./service";

const email = (process.argv[2] ?? "").trim().toLowerCase();
const service = { memberId: null, role: "service" as const };
const identite = new Identite(openDb(), () => Promise.reject(new Error("lance d'abord l'application une première fois")));

try {
  const { logins } = await identite.members(service);
  const login = logins.find((l) => l.email === email);
  if (!login) throw new Error(`Aucun compte avec l'adresse « ${email} ». Comptes existants : ${logins.map((l) => l.email).join(", ") || "aucun"}.`);
  const { password } = await identite.invite(service, { memberId: login.memberId, email });
  console.log(`\nMot de passe provisoire pour ${email} : ${password}\nIl faudra en choisir un nouveau à la connexion.\n`);
} catch (err) {
  console.error(`\n${err instanceof Error ? err.message : err}\n`);
  process.exitCode = 1;
}
