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
| 1. Fondations | Next.js + TypeScript + Tailwind, style G en composants, accueil sur données fictives | En cours |
| 2. Données et accès | Supabase (Europe), connexion par e-mail, rôles admin / membre | À faire |
| 3. Écrans principaux | Comptes, Saisie du mois, Foyer | À faire |
| 4. Pistes v0 | Moteur de règles et table des taux réglementés | Ébauche dans `src/lib/insights.ts` |
| 5. Mise en ligne | Vraies données, invitations, sauvegardes | À faire |

## Organisation du code

- `src/lib/demo-data.ts` : membres, comptes et relevés fictifs (même forme que la future base).
- `src/lib/portfolio.ts` : calculs (patrimoine net, séries, catégories, membres) pour le foyer ou un membre.
- `src/lib/insights.ts` et `src/lib/regulated-rates.ts` : pistes et taux réglementés (au 1er août 2026).
- `src/components/ui/` : briques du style G (fond, variations colorées, groupes de boutons).
- `src/app/globals.css` : jetons de couleur et classes `glass-panel`, `glass-pill`, `glass-segment`.
