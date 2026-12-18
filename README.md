# Central Finance

Plateforme de centralisation des finances de la famille : comptes courants, épargne réglementée, placements, immobilier et crédits, avec des dashboards dynamiques et des pistes d'investissement.

Direction artistique : **G · Aurore** (fond noir violet, vagues lumineuses, panneaux de verre ; vert pour les hausses, rouge pour les baisses).

## Démarrer

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:3000.

## Où en est le projet

| Phase | Contenu | État |
| --- | --- | --- |
| 1. Fondations | Next.js + TypeScript + Tailwind, style G en composants, accueil | Fait |
| 3. Écrans principaux | Saisie du mois, Comptes, Immobilier, Budget (roue budgétaire, abonnements), Pistes, Foyer | Fait (POC) |
| 4. Pistes v0 | Règles selon revenu, argent qui dort, budget et abonnements | Fait (POC) |
| 2a. Base de données | SQLite locale (`data/central-finance.db`), mêmes tables que la future base Supabase | Fait |
| 2b. Assistant | « Poser une question » : agent Claude qui lit la base et les fiches d'aide (RAG) | Fait (POC) |
| 2c. Accès | Supabase (Europe), connexion par e-mail, rôles admin / membre | À faire |
| 5. Mise en ligne | Vraies données, invitations, sauvegardes | Plus tard (test en local pour l'instant) |

Le sélecteur « Connecté en tant que » simule la connexion : l'admin voit tout le foyer, un membre ne voit que ses comptes. Ce n'est pas encore une vraie sécurité (n'importe qui sur le réseau local peut choisir un profil). « Foyer » permet d'exporter les données en JSON ou de revenir aux données de démonstration.

## Base de données

Les données sont dans un fichier SQLite, `data/central-finance.db`, créé au premier lancement avec les données de démonstration (le dossier `data/` n'est pas versionné). Pour repartir de zéro : arrêter l'appli et supprimer ce fichier. Pour sauvegarder : copier ce fichier. Un autre emplacement se choisit avec la variable `CENTRAL_FINANCE_DB`.

Si des sommes avaient été saisies dans le navigateur avant la base, elles sont importées automatiquement à la première ouverture (une copie reste dans le navigateur).

Tables (`src/lib/server/migrations.ts`) :

| Table | Contenu |
| --- | --- |
| `members` | membres du foyer, rôle (admin / membre), revenu, seuils |
| `accounts`, `account_owners` | comptes et leurs titulaires (part de chacun, comptes joints) |
| `statements` | un solde par compte et par mois (l'historique) |
| `properties`, `property_estimates` | détails des biens immobiliers et historique des estimations |
| `budget_entries`, `budget_targets` | dépenses mensuelles par catégorie et plafonds |
| `transactions` | dépenses et entrées d'argent au détail |
| `subscriptions` | abonnements et prélèvements récurrents |
| `goals` | objectifs d'épargne |
| `regulated_rates` | taux et plafonds du Livret A, LDDS, LEP |
| `knowledge_docs` + `knowledge_fts` | fiches d'aide et leur index de recherche plein texte (FTS5) |
| `assistant_log` | questions posées à l'assistant et réponses |
| `app_meta`, `schema_migrations` | réglages internes et version du schéma |

L'appli lit tout via `GET /api/data` et envoie chaque modification à `POST /api/actions` ; la même fonction `applyAction` (`src/lib/actions.ts`) sert à l'écran et dans la base.

## Assistant « Poser une question »

Le bouton « Poser une question » (en haut) ouvre une conversation. L'assistant (Claude Opus 5.5, via l'API Claude) répond à partir des comptes du membre connecté : il appelle des outils en lecture seule (patrimoine, comptes, historique, budget, mouvements, abonnements, objectifs, pistes, taux) et cherche dans les fiches d'aide (`src/lib/server/knowledge.ts`). Un membre ne peut interroger que ses propres comptes ; l'admin peut interroger tout le foyer. Il ne modifie jamais rien. Les échanges sont gardés dans `assistant_log`.

Pour l'activer, sur l'ordinateur qui fait tourner l'appli :

```bash
ant auth login   # ou mettre ANTHROPIC_API_KEY=... dans .env.local
npm run dev
```

Chaque question est facturée par l'API Claude (quelques centimes). Si Claude Code signale que sa propre connexion (`/login`) expire, refaire `/login` d'abord, sinon Claude Code peut basculer sur cette connexion de la console.

## Estimation immobilière

La page Immobilier estime un bien à partir du prix médian au m² des ventes de sa commune : jeu de données « Prix immobilier par commune, ventes 2014 à 2025 (DVF), millésime 2026 » publié par Terralyse sur data.gouv.fr (Licence Ouverte 2.0). Le fichier est téléchargé au premier usage par le serveur local, puis gardé dans `.cache/` (il faut donc internet la première fois). Ajustements : à rénover −15 %, refait à neuf +10 %, extérieur +5 %, DPE F ou G −10 %. Sans connexion, on peut saisir un prix au m² à la main.

## Organisation du code

- `src/lib/types.ts` : modèle de données (futur schéma Supabase).
- `src/lib/seed.ts` : membres, comptes, budgets et abonnements fictifs.
- `src/lib/store.tsx` : données côté navigateur, chargées depuis la base ; `src/lib/actions.ts` : les modifications possibles.
- `src/lib/server/db.ts`, `migrations.ts` : base SQLite ; `src/lib/server/assistant.ts` : l'assistant et ses outils.
- `src/lib/portfolio.ts` : calculs (patrimoine net, séries, catégories, membres) pour le foyer ou un membre.
- `src/lib/budget.ts` : roue budgétaire, règle 50/30/20, abonnements.
- `src/lib/insights.ts` et `src/lib/regulated-rates.ts` : pistes et taux réglementés (au 1er août 2026).
- `src/lib/estimation.ts`, `src/lib/server/dvf.ts`, `src/app/api/communes/` : estimation immobilière.
- `src/components/ui/` : briques du style G.
- `src/app/globals.css` : jetons de couleur et classes `glass-*`.
