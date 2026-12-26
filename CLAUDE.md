# Central Finance : consignes pour Claude Code

Application des finances de la famille (comptes, livrets, placements, immobilier, crédits, budget), pour environ 20 utilisateurs. Pas d'API bancaire : saisie manuelle chaque mois. L'interface et les échanges sont en français.

## Lancer

- `npm install` puis `npm run dev` à la racine : site sur http://localhost:3000, passerelle 4000, identite 4001, patrimoine 4002, budget 4003, immobilier 4004, conseil 4005, assistant 4006.
- Pas de mise en ligne pour l'instant : on teste en local uniquement.
- Vérifications : `npm run check` (types, lint, tests, build) et `npm run e2e` (Playwright, `tests/e2e/`, ports 3000 et 400x libres). Un seul paquet : `npm test -w @cf/patrimoine`.
- Toute nouvelle action de `packages/domain` a son test dans `packages/domain/test/actions.test.ts` (sinon les types échouent).
- Assistant « Poser une question » : `ant auth login`, ou `ANTHROPIC_API_KEY` dans `.env.local` à la racine (lu par les services au démarrage).

## Architecture (microservices, voir README)

- `apps/web` : écrans Next.js 16 seulement, aucun accès direct à une base. Lire `apps/web/AGENTS.md` avant de toucher au code Next.
- `services/gateway` : seule porte du site. Vérifie la session (cookie `cf_session`) auprès d'`identite`, puis ajoute le membre, son rôle et le jeton interne.
- `services/identite` : membres, comptes de connexion (scrypt), sessions, invitations.
- `services/patrimoine` : comptes, titulaires, relevés. Supprimer un compte passe par un appel interne à `budget` et `immobilier` (`/internal/account-deleted`), jamais par le site.
- `services/budget` : dépenses par catégorie, plafonds, mouvements, abonnements, objectifs.
- `services/immobilier` : détails des biens (clé : l'identifiant du compte chez `patrimoine`, à qui il demande quels comptes l'appelant voit), estimations et leur historique, prix par commune. La valeur d'un bien reste le dernier relevé de son compte.
- `services/conseil` : pistes (`src/insights.ts`), taux des livrets avec historique, seuils des règles. Il lit `patrimoine`, `budget` et `identite` avec les droits de l'appelant. Ne jamais écrire un taux en dur dans le code : une base neuve part de la migration, la suite se saisit dans Foyer.
- `services/assistant` : « Poser une question » (`src/tools.ts`, outils en lecture seule), fiches d'aide (`src/knowledge.ts`), journal des questions (admin). Il lit les autres services avec les droits de l'appelant. Garder le modèle `claude-opus-5-5` et `fallbacks: "default"`. Dans les tests, toujours un faux Claude, jamais d'appel facturé.
- `packages/domain` : types, `Action` + `applyAction` (utilisée par le site pour l'affichage immédiat et par les services pour l'écriture), données de démo, calculs.
- `packages/service-kit` : `startService`, `callService`, `HttpError`, droits (`requireAdmin`, `isPrivileged`) ; `@cf/service-kit/db` : `openDatabase` et ses migrations.
- Règles : chaque service possède sa base (SQLite dans `data/`, schéma dans `src/migrations.ts`, migrations ajoutées, jamais modifiées) ; un service ne lit jamais la base d'un autre, il appelle son API ; les droits sont vérifiés dans le service (un membre ne voit et ne modifie que ses données, l'admin voit tout).
- Développer par composant : nouvelle action ou type dans `packages/domain`, règle et route dans le service du domaine, routage de l'action dans `servicesFor` (`apps/web/src/lib/api.ts`), écran dans `apps/web`.

## Style

- Direction artistique « Marine », esprit banque privée, sobre : menu bleu nuit à gauche (bandeau en haut sur téléphone), contenu sur fond gris très clair, cartes blanches à filets fins, titres et grands montants en Libre Caslon, texte en Inter, touche dorée discrète. Classes `cf-*` et couleurs (`ink`, `muted`, `line`, `navy`, `gold`, `gain`, `loss`…) dans `apps/web/src/app/globals.css`. Hausses en vert #1F6B4A, baisses en rouge #A33A3A. Maquette de référence : https://claude.ai/artifact/6F37F5byxMMHv6Mez8r5E5 (B · Marine). Appli simple : 5 onglets (Accueil, Budget, Patrimoine, Pistes, Foyer).
- Ordinateur d'abord, mais aucune page ne doit déborder à 390 px de large.
- Textes de l'interface en français simple, lisibles par des parents non spécialistes.

## Façon de travailler

- Le propriétaire (Matthieu, admin du foyer) ne veut pas valider chaque tâche : avancer et committer en français.
- Feuille de route : `docs/plan-v1.md`. Une branche par phase (`v1/phase-N-nom`), poussée sur GitHub ; **ne pas fusionner dans `main`** : Matthieu fusionne lui-même (il apprend). Donner la commande de fusion à la fin.
- La connexion est réelle : l'identité vient toujours de la session, jamais d'un en-tête du navigateur. Seules `GET/POST identite/setup`, `POST identite/login` et `/api/health` répondent sans session (`PUBLIC` dans `services/gateway/src/main.ts`) ; ne pas en ajouter sans raison.
- Une base neuve est vide. Les tests de bout en bout passent par le vrai premier lancement (`tests/e2e/installation.spec.ts`), puis réutilisent les sessions ouvertes (`sessionOf`).
