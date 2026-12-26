# Central Finance

Plateforme de centralisation des finances de la famille : comptes courants, épargne réglementée, placements, immobilier et crédits, avec des dashboards dynamiques et des pistes d'investissement.

Direction artistique : **Marine**, esprit banque privée (menu bleu nuit, cartes blanches à filets fins, titres à empattements, touche dorée ; vert pour les hausses, rouge pour les baisses).

## Démarrer

Node.js 22 ou plus récent.

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:3000. `npm run dev` lance le site et les services ensemble (passerelle 4000, identité 4001, patrimoine 4002, budget 4003, immobilier 4004, conseil 4005, assistant 4006). Pour tout lancer en conteneurs à la place : `docker compose up --build`. Les conteneurs ont leurs propres données, séparées du dossier `data/` ; elles survivent à `docker compose down`.

## Se connecter

Au premier lancement, le site demande de créer le compte administrateur, puis de choisir entre un foyer vide et une famille de démonstration.

- **Inviter quelqu'un** : page Foyer, « Inviter ». L'appli affiche un mot de passe provisoire, à dire de vive voix ; la personne choisit le sien à sa première connexion.
- **Un enfant** n'a pas besoin de compte : l'administrateur saisit pour lui.
- **Mot de passe oublié** : l'administrateur en donne un nouveau depuis Foyer. Si c'est l'administrateur qui l'a oublié, sur l'ordinateur qui fait tourner l'appli : `npm run mot-de-passe -- son@adresse.fr`.

Chaque membre ne voit et ne modifie que ses données ; l'administrateur voit tout le foyer. Les mots de passe sont hachés (scrypt), une session dure 30 jours, et 5 essais ratés bloquent une adresse pendant un quart d'heure. L'appli tourne en http, sans chiffrement : à garder sur le réseau de la maison, pas sur internet.

## Architecture : un composant par domaine

Le site Next.js ne contient que les écrans. Tout `/api/…` part vers la passerelle, qui vérifie la session, en déduit le membre et transmet au service concerné. Chaque service possède sa base et n'est joignable qu'avec le jeton interne (`CF_INTERNAL_TOKEN`, à changer en production). Plan complet : [Architecture backend en microservices](https://claude.ai/artifact/R7apd1ZWCCbAbDUCroxUKo).

| Composant | Dossier | Rôle | Base |
| --- | --- | --- | --- |
| Site | `apps/web` | Écrans (Next.js) | aucune |
| Passerelle | `services/gateway` | Point d'entrée, vérification de la session, routage | aucune |
| Identité | `services/identite` | Membres, comptes de connexion, sessions, invitations | `data/identite.db` |
| Patrimoine | `services/patrimoine` | Comptes, titulaires, relevés | `data/patrimoine.db` |
| Budget | `services/budget` | Dépenses, plafonds, mouvements, abonnements, objectifs d'épargne | `data/budget.db` |
| Immobilier | `services/immobilier` | Détails des biens, estimations et leur historique, prix par commune | `data/immobilier.db` |
| Conseil | `services/conseil` | Pistes, taux des livrets et leur historique, seuils des règles | `data/conseil.db` |
| Assistant | `services/assistant` | « Poser une question », fiches d'aide, journal des questions | `data/assistant.db` |
| Domaine partagé | `packages/domain` | Types, actions, données de démo, calculs | – |
| Socle des services | `packages/service-kit` | Serveur, santé, jeton interne, appels entre services | – |

Un bien est un compte de `patrimoine` (nom, titulaires, valeur : son dernier relevé) complété par `immobilier` (surface, commune, crédit, estimations). Quand on supprime un compte, `patrimoine` prévient lui-même `budget`, qui détache les objectifs liés, et `immobilier`, qui oublie le bien ; si l'un des deux ne répond pas, rien n'est supprimé.

Une nouvelle fonctionnalité se développe dans le service de son domaine : action ou type dans `packages/domain`, règle et route dans le service, écran dans `apps/web`.

## Vérifier avant de pousser

```bash
npm run check                     # types, lint, tests de chaque service, build du site
npx playwright install chromium   # une seule fois : le navigateur des tests
npm run e2e                       # le vrai site dans un navigateur, sur une base jetable
```

`npm run e2e` utilise les mêmes ports que l'appli : arrêter `npm run dev` (ou Docker) avant. Il ne touche jamais au dossier `data/`, et un faux Claude (`tests/e2e/faux-claude.mjs`) répond à la place du vrai : rien n'est facturé. Un seul service : `npm test -w @cf/patrimoine`. GitHub lance les deux commandes à chaque push (`.github/workflows/ci.yml`).

## Où en est le projet

| Phase | Contenu | État |
| --- | --- | --- |
| 1. Fondations | Next.js + TypeScript + Tailwind, style G en composants, accueil | Fait |
| 3. Écrans principaux | Saisie du mois, Comptes, Immobilier, Budget (roue budgétaire, abonnements), Pistes, Foyer | Fait (POC) |
| 4. Pistes | Règles selon revenu, argent qui dort, budget et abonnements, calculées par le service `conseil` | Fait |
| 2a. Base de données | SQLite locale, une base par service | Fait |
| 2d. Microservices | Passerelle, services identité, patrimoine, budget, immobilier, conseil et assistant | Fait |
| 2b. Assistant | « Poser une question » : agent Claude qui lit les comptes et les fiches d'aide (RAG), journal pour l'administrateur | Fait |
| 2c. Accès | Connexion par e-mail et mot de passe, rôles admin / membre, invitations | Fait |
| 5. Mise en ligne | Vraies données, invitations, sauvegardes | Plus tard (test en local pour l'instant) |

« Foyer » permet d'exporter les données en JSON, de charger la démonstration ou de tout effacer.

## Base de données

Chaque service a son fichier SQLite dans `data/` (non versionné), créé vide au premier lancement : `identite.db` pour les membres et les connexions, `patrimoine.db` pour les comptes, `budget.db` pour le budget, `immobilier.db` pour les biens, `conseil.db` pour les taux et les seuils, `assistant.db` pour les fiches d'aide et le journal des questions. Pour repartir de zéro : arrêter l'appli et vider `data/`. Pour sauvegarder : copier `data/`. Un autre emplacement se choisit avec `CF_DATA_DIR`.

`data/central-finance.db` est l'ancienne base unique : plus rien ne l'utilise, à part l'assistant qui y reprend les anciennes questions à son premier lancement. Pour une base plus ancienne que le service `conseil`, lancer d'abord une fois la version `f0265d1` (`git switch --detach f0265d1`, `npm install`, `npm run dev`, se connecter et ouvrir chaque page) : elle répartit les données entre les services.

Si des sommes avaient été saisies dans le navigateur avant la base, l'écran de premier lancement propose de les reprendre (une copie reste dans le navigateur).

Tables (`src/migrations.ts` de chaque service) :

| Table | Contenu |
| --- | --- |
| `members` | membres du foyer, rôle (admin / membre), revenu, seuils |
| `users`, `sessions`, `login_failures` | comptes de connexion, sessions ouvertes, essais ratés |
| `accounts`, `account_owners` | comptes et leurs titulaires (part de chacun, comptes joints) |
| `statements` | un solde par compte et par mois (l'historique) |
| `properties`, `property_estimates` | détails des biens immobiliers et historique des estimations (une par mois) |
| `legacy_properties` | biens que `patrimoine` gardait avant le service immobilier (lus une fois) |
| `budget_entries`, `budget_targets` | dépenses mensuelles par catégorie et plafonds |
| `transactions` | dépenses et entrées d'argent au détail |
| `subscriptions` | abonnements et prélèvements récurrents |
| `goals` | objectifs d'épargne |
| `regulated_rates` | taux et plafonds du Livret A, LDDS, LEP, une ligne par date d'effet |
| `rules` | seuils des pistes changés par l'administrateur |
| `knowledge_docs` + `knowledge_fts` | fiches d'aide et leur index de recherche plein texte (FTS5) |
| `assistant_log` | questions posées à l'assistant et réponses |
| `app_meta`, `schema_migrations` | réglages internes et version du schéma |

Le site lit `GET /api/<service>/snapshot` et envoie chaque modification à `POST /api/<service>/actions` ; la même fonction `applyAction` (`packages/domain/src/actions.ts`) sert à l'écran et dans les services. Un membre ne reçoit que ses propres données ; seul l'admin voit tout le foyer.

## Pistes et taux des livrets

Le service `conseil` calcule les pistes à partir des comptes, du budget et des réglages de chaque membre, demandés aux autres services avec les droits de la personne connectée : un membre ne reçoit que ses pistes. Le site les redemande après chaque modification.

Quand l'État change un taux (en général le 1er février et le 1er août), l'administrateur le saisit dans Foyer, « Taux des livrets », avec sa date d'effet. Un taux annoncé peut être saisi à l'avance : il s'applique tout seul le jour venu. Les pistes, les jauges de l'accueil, le détail des livrets et l'assistant utilisent ces taux. Les seuils des pistes (par exemple à partir de combien l'argent « dort ») se règlent au même endroit.

## Assistant « Poser une question »

Le bouton « Poser une question » (en haut) ouvre une conversation. L'assistant (Claude Opus 5.5, via l'API Claude) répond à partir des comptes du membre connecté : les services lui donnent ces données avec les droits de la personne qui demande, et il les lit avec des outils en lecture seule (patrimoine, comptes, historique, budget, mouvements, abonnements, objectifs, pistes, taux) et cherche dans les fiches d'aide (`services/assistant/src/knowledge.ts`). Un membre ne peut interroger que ses propres comptes ; l'admin peut interroger tout le foyer. Il ne modifie jamais rien. Les échanges sont gardés dans `assistant_log` ; l'administrateur les relit dans Foyer, « Questions posées », et la fenêtre de l'assistant prévient les autres membres.

Pour l'activer, sur l'ordinateur qui fait tourner l'appli :

```bash
ant auth login   # ou mettre ANTHROPIC_API_KEY=... dans .env.local à la racine
npm run dev
```

Chaque question est facturée par l'API Claude (quelques centimes). Si Claude Code signale que sa propre connexion (`/login`) expire, refaire `/login` d'abord, sinon Claude Code peut basculer sur cette connexion de la console.

## Estimation immobilière

La page Immobilier estime un bien à partir du prix médian au m² des ventes de sa commune : jeu de données « Prix immobilier par commune, ventes 2014 à 2025 (DVF), millésime 2026 » publié par Terralyse sur data.gouv.fr (Licence Ouverte 2.0). Le fichier est téléchargé au premier usage par le service `immobilier`, puis gardé dans `data/cache/` (il faut donc internet la première fois). Ajustements : à rénover −15 %, refait à neuf +10 %, extérieur +5 %, DPE F ou G −10 %. Sans connexion, on peut saisir un prix au m² à la main.

Pendant la saisie, le site affiche un aperçu ; l'estimation gardée est calculée par le service à l'enregistrement, une par mois, et l'historique s'affiche sous le bien. Elle ne change pas la valeur du bien dans le patrimoine tant qu'on ne clique pas sur « Retenir … comme valeur ». « Réestimer tous les biens » (administrateur) refait le calcul pour tout le foyer, par exemple après un nouveau millésime (`services/immobilier/src/dvf.ts`).
