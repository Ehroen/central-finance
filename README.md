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
| 2. Données et accès | Supabase (Europe), connexion par e-mail, rôles admin / membre | À faire |
| 5. Mise en ligne | Vraies données, invitations, sauvegardes | Plus tard (test en local pour l'instant) |

Pour l'instant, les données sont gardées dans le navigateur (localStorage). Le sélecteur « Connecté en tant que » simule la connexion : l'admin voit tout le foyer, un membre ne voit que ses comptes. « Foyer » permet d'exporter les données en JSON ou de revenir aux données de démonstration.

## Estimation immobilière

La page Immobilier estime un bien à partir du prix médian au m² des ventes de sa commune : jeu de données « Prix immobilier par commune, ventes 2014 à 2025 (DVF), millésime 2026 » publié par Terralyse sur data.gouv.fr (Licence Ouverte 2.0). Le fichier est téléchargé au premier usage par le serveur local, puis gardé dans `.cache/` (il faut donc internet la première fois). Ajustements : à rénover −15 %, refait à neuf +10 %, extérieur +5 %, DPE F ou G −10 %. Sans connexion, on peut saisir un prix au m² à la main.

## Organisation du code

- `src/lib/types.ts` : modèle de données (futur schéma Supabase).
- `src/lib/seed.ts` : membres, comptes, budgets et abonnements fictifs.
- `src/lib/store.tsx` : base locale (navigateur) et actions de saisie.
- `src/lib/portfolio.ts` : calculs (patrimoine net, séries, catégories, membres) pour le foyer ou un membre.
- `src/lib/budget.ts` : roue budgétaire, règle 50/30/20, abonnements.
- `src/lib/insights.ts` et `src/lib/regulated-rates.ts` : pistes et taux réglementés (au 1er août 2026).
- `src/lib/estimation.ts`, `src/lib/server/dvf.ts`, `src/app/api/communes/` : estimation immobilière.
- `src/components/ui/` : briques du style G.
- `src/app/globals.css` : jetons de couleur et classes `glass-*`.
