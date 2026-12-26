# Plan V1 de Central Finance

> **À lire par Claude Code avant chaque phase**, avec `CLAUDE.md` et le `README.md`.
> Une phase = une session de travail = une branche. Ne passe à la phase suivante qu'une fois la précédente fusionnée par Matthieu.

## Ce que veut dire « V1 complète qui fonctionne »

À la fin de ce plan, Central Finance :

1. tourne sur l'ordinateur de Matthieu avec `npm run dev` **et** avec `docker compose up --build`, sans étape manuelle ;
2. a une **vraie connexion** (e-mail + mot de passe) : chaque membre ne voit que ses données, l'admin voit tout ;
3. démarre sur un **vrai foyer vide** (les données de démo deviennent une option) ;
4. a son backend découpé en **sept composants** : `gateway`, `identite`, `patrimoine`, `budget`, `immobilier`, `conseil`, `assistant` (le service temporaire `noyau` a disparu) ;
5. garde **toutes les fonctions actuelles** : accueil, budget (mouvements, plafonds, roue, abonnements, objectifs), patrimoine (comptes, saisie du mois, immobilier et estimation), pistes, foyer, assistant « Poser une question » ;
6. sauvegarde ses données automatiquement et sait les exporter / réimporter ;
7. est vérifiée à chaque changement : types, lint, tests de chaque service, tests de bout en bout, build (en local et sur GitHub Actions).

Hors V1 (V2) : mise en ligne (Vercel, PostgreSQL / Supabase), envoi d'e-mails, application mobile, connexion bancaire automatique.

## Règles pour toutes les phases

- **Branche** : `v1/phase-N-nom` créée depuis `main` à jour. Commits en français. Pousse la branche, **ne fusionne pas dans `main`** : Matthieu fait la fusion lui-même (il apprend). Termine la phase en lui donnant la commande de fusion.
- **Par composant** : un service possède ses tables et n'est lu que par son API. Jamais de lecture de la base d'un autre service. Les migrations existantes ne se modifient pas, on en ajoute.
- **Reprise des données** : quand un domaine quitte `noyau` pour un nouveau service, le nouveau service reprend les données au premier lancement par une route interne de `noyau` (même mécanisme que `patrimoine` avec `/internal/legacy-accounts`). Aucune donnée saisie ne doit être perdue.
- **Droits** : vérifiés dans chaque service avec l'identité transmise par la passerelle (`req.caller`). Un test par règle de droit.
- **Interface** : style G · Aurore, textes en français simple, rien qui déborde à 390 px.
- **Fin de phase** : `npm run check` passe (créé en phase 0), les critères « Terminé quand » sont tous vrais, le README est à jour.

## Vue d'ensemble

| Phase | Contenu | Composants touchés |
| --- | --- | --- |
| 0 | Filet de sécurité : `npm run check`, tests de bout en bout, CI GitHub, Docker vérifié | tous |
| 1 | Service `identite` et vraie connexion | identite, gateway, web, noyau |
| 2 | Service `budget` | budget, noyau, web |
| 3 | Service `immobilier` | immobilier, patrimoine, noyau, web |
| 4 | Service `conseil` (pistes et taux) | conseil, web |
| 5 | Service `assistant`, suppression de `noyau` | assistant, noyau, web |
| 6 | Finitions produit : vrai foyer, sauvegardes, export, rappels, états vides | tous |
| 7 | Recette V1 et guide utilisateur | tous |

---

## Phase 0 : filet de sécurité

But : pouvoir tout changer ensuite sans casser l'existant.

1. Script racine `npm run check` qui enchaîne : `typecheck` de tous les paquets, `lint` du site, tests de chaque service (`npm test --workspaces --if-present`), `build` du site.
2. Ajouter un script `test` à chaque service et paquet qui en a besoin (Node `node:test` via `tsx --test`). Tests du domaine partagé : `applyAction` pour chaque type d'action, `normalizeData`, calculs principaux (`totals`, `wheel`, `insights` sur les données de démo).
3. Tests de bout en bout Playwright dans `tests/e2e/` (`npm run e2e`) qui lancent site + services sur une base temporaire (`CF_DATA_DIR` dans un dossier jetable) et vérifient : chaque page s'ouvre sans erreur console ; saisie d'un solde puis rechargement ; ajout d'une dépense ; un membre non admin ne voit pas les comptes des autres ; aucune page ne déborde à 390 px.
4. GitHub Actions `.github/workflows/ci.yml` : `npm ci`, `npm run check`, `npm run e2e` sur chaque push et pull request.
5. Vérifier `docker compose up --build` de bout en bout et corriger ce qui bloque (le fichier n'a jamais été lancé).

**Terminé quand** : `npm run check` et `npm run e2e` passent en local et sur GitHub ; `docker compose up --build` ouvre le site sur http://localhost:3000 avec les données.

## Phase 1 : service `identite` et vraie connexion

But : remplacer « Connecté en tant que » (en-tête `x-cf-member` envoyé par le navigateur, falsifiable) par une vraie session.

1. Nouveau service `services/identite` (port 4001) avec sa base `data/identite.db` :
   - `members` (repris de `noyau` : nom, rôle, revenu, seuils) ;
   - `users` : e-mail unique, hachage du mot de passe (`crypto.scrypt` avec sel, comparaison en temps constant), lien vers un membre ;
   - `sessions` : identifiant aléatoire, membre, expiration (30 jours), dernière activité.
   Les membres mineurs n'ont pas de compte utilisateur : l'admin saisit pour eux.
2. Routes : `POST /login`, `POST /logout`, `GET /me`, `POST /password` (changer son mot de passe), `GET/POST /members` (liste, ajout et modification, admin pour les autres), `POST /invitations` (admin : crée le compte d'un membre avec un mot de passe provisoire à transmettre de vive voix, changé à la première connexion), `GET /internal/session/:id` (pour la passerelle), `GET /internal/members`.
3. Premier lancement : si aucun utilisateur n'existe, le site affiche « Créer le compte administrateur » (nom, e-mail, mot de passe) puis propose « Commencer avec un foyer vide » ou « Charger les données de démonstration ».
4. Passerelle : lit le cookie de session (`cf_session`, httpOnly, SameSite=Lax), le vérifie auprès d'`identite` (cache 30 s), refuse sinon (401), et transmet `x-cf-member` / `x-cf-role`. Elle **ignore** tout en-tête `x-cf-member` venant du navigateur. Limiter les essais de connexion (5 échecs par e-mail et par 15 minutes).
5. Site : page `/connexion`, redirection vers elle si 401, bouton « Se déconnecter », page « Mon compte » (mot de passe) dans Foyer. Supprimer le sélecteur « Connecté en tant que » ; l'admin garde le choix du périmètre (foyer ou un membre) déjà présent sur les pages.
6. `noyau` ne gère plus les membres : il les lit chez `identite` quand il en a besoin.
7. Mettre à jour `CLAUDE.md` (la connexion n'est plus simulée).

**Terminé quand** : sans session, toute route `/api/…` répond 401 ; Anne connectée ne peut ni lire ni modifier les comptes de Matthieu, même en forgeant ses requêtes (tests) ; le premier lancement sur un dossier `data/` vide mène à la création du compte admin ; les membres et leurs réglages existants sont repris.

## Phase 2 : service `budget`

1. Nouveau service `services/budget` (port 4003), base `data/budget.db` : dépenses mensuelles par catégorie, plafonds, mouvements, abonnements, objectifs d'épargne. Reprise depuis `noyau`.
2. Routes `GET /snapshot`, `POST /actions` pour les actions du budget ; règles de droits actuelles de `noyau/src/domain.ts` déplacées et testées.
3. Supprimer un compte (service `patrimoine`) doit détacher les objectifs liés : `patrimoine` appelle `budget` en interne (`POST /internal/account-deleted`) au lieu que le site envoie l'action aux deux.
4. Site : `servicesFor` envoie les actions du budget à `budget`.

**Terminé quand** : `noyau` n'a plus aucune table de budget utilisée ; tests de droits et de reprise passent ; les pages Budget et Accueil fonctionnent comme avant.

## Phase 3 : service `immobilier`

1. Nouveau service `services/immobilier` (port 4004), base `data/immobilier.db` : détails des biens (clé = identifiant du compte chez `patrimoine`), historique des estimations, cache des prix par commune (`data/cache/`).
2. Déplacer `dvf.ts` et la route `/communes` ; reprendre les biens depuis `patrimoine` (tables `properties`, `property_estimates`), puis retirer ces tables de `patrimoine` par une nouvelle migration.
3. Route `POST /estimate` qui calcule l'estimation côté serveur (aujourd'hui calculée dans le navigateur) et l'enregistre dans l'historique ; route de recalcul de tous les biens quand le jeu de données change.
4. Site : la page Immobilier lit `immobilier` et `patrimoine` (valeur du bien = dernier relevé du compte).

**Terminé quand** : créer, modifier, estimer, supprimer un bien fonctionne ; l'historique des estimations s'affiche ; la suppression du compte chez `patrimoine` supprime le bien (appel interne).

## Phase 4 : service `conseil`

1. Nouveau service `services/conseil` (port 4005), base `data/conseil.db` : taux réglementés (Livret A, LDDS, LEP, avec date d'effet et historique), seuils des règles.
2. `GET /pistes` : calcule les pistes côté serveur à partir des API `patrimoine`, `budget` et `identite`, avec les droits du membre qui demande (déplacer `insights.ts` dans le service, garder des tests sur les données de démo).
3. Écran admin (dans Foyer) pour mettre à jour les taux quand ils changent ; les jauges des livrets et les pistes utilisent ces taux.

**Terminé quand** : la page Pistes et les jauges lisent `conseil` ; changer un taux dans Foyer se voit partout ; un membre ne reçoit que ses pistes.

## Phase 5 : service `assistant` et fin de `noyau`

1. Nouveau service `services/assistant` (port 4006), base `data/assistant.db` : fiches d'aide et index plein texte (FTS5), journal des questions.
2. Les outils de l'agent appellent les API des services **avec les droits du membre qui pose la question** (plus de lecture globale filtrée après coup). Garder : modèle `claude-opus-5-5`, repli `fallbacks: "default"`, outils en lecture seule, réponses simples en français.
3. Admin : page « Questions posées » (journal) dans Foyer.
4. Supprimer `services/noyau` et ses routes ; la passerelle ne connaît plus que les sept composants.

**Terminé quand** : le dossier `services/noyau` n'existe plus ; toutes les pages et l'assistant fonctionnent ; sans clé API, l'assistant affiche le message d'aide actuel.

## Phase 6 : finitions produit

1. **Vrai foyer** : l'appli fonctionne sans aucune donnée (tous les écrans ont un état vide clair qui dit quoi faire, par exemple « Ajoute ton premier compte »). Bouton admin « Charger / effacer les données de démonstration ».
2. **Export / import** : l'admin exporte tout le foyer en un fichier JSON (la passerelle assemble l'export de chaque service) et peut le réimporter. Remplacer le texte obsolète de Foyer « données enregistrées dans ce navigateur ».
3. **Sauvegardes automatiques** : chaque service copie sa base une fois par jour dans `data/sauvegardes/AAAA-MM-JJ/` (API de sauvegarde de SQLite), garde les 30 dernières ; bouton « Sauvegarder maintenant » pour l'admin.
4. **Rappel de saisie** : sur l'Accueil, « Les soldes de décembre ne sont pas encore saisis » avec un bouton vers la saisie, par membre.
5. **Fiabilité** : messages d'erreur compréhensibles partout, page « service indisponible » si un service ne répond pas (santé via `/api/health`), journaux des services lisibles.
6. **Mobile** : passe complète à 390 px (navigation, tableaux, formulaires, fenêtre de l'assistant).
7. **Accessibilité** : contrastes, navigation au clavier, libellés des champs.

**Terminé quand** : un nouveau foyer peut être créé et rempli de zéro sans données de démo ; export puis import redonne exactement les mêmes données (test) ; une sauvegarde datée apparaît dans `data/sauvegardes/`.

## Phase 7 : recette V1

1. Scénario de bout en bout automatisé : création du compte admin, ajout de deux membres (un adulte avec compte, un mineur sans compte), ajout de comptes, saisie de deux mois, dépenses, objectif, bien immobilier, pistes, connexion de l'autre adulte et vérification de ce qu'il voit.
2. Guide utilisateur en français simple pour la famille (`docs/guide.md`) : se connecter, saisir ses soldes chaque mois, ajouter une dépense, poser une question.
3. README final : installation, lancement, sauvegarde et restauration, architecture.
4. Liste des limites connues et de la V2.

**Terminé quand** : le scénario passe en local et sur GitHub ; `docker compose up --build` sur une machine neuve donne une appli utilisable ; Matthieu peut étiqueter la version : `git tag v1.0.0 && git push --tags`.

---

## Comment donner une phase à Claude Code

Dans le terminal WSL, dans le dossier du projet, lancer `claude` puis écrire par exemple :

> Lis docs/plan-v1.md, CLAUDE.md et le README. Fais la phase 0 en entier sur une branche v1/phase-0-filet. Ne fusionne pas dans main : à la fin, pousse la branche et dis-moi comment la fusionner moi-même.
