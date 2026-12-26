// Fiches de la base de connaissances de l'assistant. Elles sont chargées dans la
// table knowledge_docs au démarrage (et mises à jour si le texte change).
// Règle : uniquement des informations stables et vérifiables ; les chiffres qui
// changent (taux réglementés) viennent du service conseil.

export const KNOWLEDGE: { slug: string; title: string; tags: string; source?: string; body: string }[] = [
  {
    slug: "livret-a",
    title: "Livret A",
    tags: "livret épargne réglementée précaution plafond taux",
    source: "service-public.fr",
    body:
      "Le Livret A est un compte d'épargne réglementé, sans risque et disponible à tout moment. Les intérêts ne sont soumis ni à l'impôt sur le revenu ni aux prélèvements sociaux. Le plafond de versements est de 22 950 € pour un particulier (les intérêts peuvent faire dépasser ce plafond). Une seule personne ne peut avoir qu'un Livret A. Le taux est fixé par l'État et révisé deux fois par an (1er février et 1er août). Les intérêts sont calculés par quinzaine : un versement compte à partir du 1er ou du 16 du mois suivant. C'est le support idéal pour l'épargne de précaution.",
  },
  {
    slug: "ldds",
    title: "LDDS (Livret de développement durable et solidaire)",
    tags: "livret ldds ldd épargne réglementée plafond taux",
    source: "service-public.fr",
    body:
      "Le LDDS fonctionne comme le Livret A : même taux, intérêts exonérés d'impôt et de prélèvements sociaux, argent disponible à tout moment. Son plafond est de 12 000 €. Une personne majeure peut en détenir un seul. Il complète le Livret A une fois celui-ci plein : Livret A + LDDS = 34 950 € d'épargne défiscalisée et disponible par personne.",
  },
  {
    slug: "lep",
    title: "LEP (Livret d'épargne populaire)",
    tags: "livret lep épargne réglementée revenus modestes plafond taux",
    source: "service-public.fr",
    body:
      "Le LEP est réservé aux personnes dont le revenu fiscal de référence ne dépasse pas un plafond fixé chaque année. Son taux est supérieur à celui du Livret A, et les intérêts sont exonérés d'impôt et de prélèvements sociaux. Le plafond de versements est de 10 000 €. La banque vérifie l'éligibilité chaque année avec l'avis d'imposition. Quand on y a droit, c'est en général le premier livret à remplir.",
  },
  {
    slug: "epargne-precaution",
    title: "Épargne de précaution",
    tags: "précaution coussin sécurité urgence mois de dépenses",
    body:
      "L'épargne de précaution est une réserve pour les imprévus (panne, perte de revenus, frais de santé). On vise en général 3 à 6 mois de dépenses, sur des supports sans risque et disponibles : Livret A, LDDS, LEP. Dans Central Finance, le nombre de mois visé se règle par membre dans la page Foyer ; les pistes calculent ce qui manque. Une fois cette réserve en place, l'argent en plus peut être placé à plus long terme (PEA, assurance-vie).",
  },
  {
    slug: "pea",
    title: "PEA (Plan d'épargne en actions)",
    tags: "pea bourse actions etf plafond fiscalité long terme",
    source: "service-public.fr",
    body:
      "Le PEA permet d'investir en actions européennes et en ETF éligibles. Le plafond de versements est de 150 000 € (le solde peut dépasser ce montant grâce aux gains). Après 5 ans, les gains sont exonérés d'impôt sur le revenu lors des retraits (les prélèvements sociaux restent dus) et les retraits ne ferment plus le plan. L'ouvrir tôt permet de « prendre date ». C'est un placement à long terme, dont la valeur varie avec les marchés : il ne convient pas à l'épargne de précaution.",
  },
  {
    slug: "assurance-vie",
    title: "Assurance-vie",
    tags: "assurance-vie fonds euros unités de compte transmission fiscalité",
    source: "service-public.fr",
    body:
      "L'assurance-vie est une enveloppe d'épargne sans plafond de versements. Le fonds en euros garantit le capital ; les unités de compte (actions, ETF, immobilier) peuvent rapporter plus mais avec un risque de perte. Après 8 ans, les gains retirés bénéficient chaque année d'un abattement de 4 600 € (9 200 € pour un couple soumis à imposition commune). Elle sert aussi à transmettre un capital aux bénéficiaires désignés dans un cadre fiscal avantageux. L'argent reste disponible, mais des frais (versement, gestion) s'appliquent selon le contrat.",
  },
  {
    slug: "regle-50-30-20",
    title: "Règle 50 / 30 / 20 et budget",
    tags: "budget règle 50 30 20 besoins envies épargne roue budgétaire",
    body:
      "La règle 50 / 30 / 20 propose de répartir le revenu mensuel : 50 % pour les besoins (logement, alimentation, transports, énergie, santé), 30 % pour les envies (loisirs, restaurants, shopping, voyages, abonnements), 20 % pour l'épargne. C'est un repère, pas une obligation. Dans Central Finance, la page Budget montre cette répartition, la roue budgétaire et les dépenses par catégorie, avec des plafonds par catégorie et une alerte en cas de dépassement.",
  },
  {
    slug: "abonnements",
    title: "Faire le tri dans ses abonnements",
    tags: "abonnements streaming économies résiliation prélèvements",
    body:
      "Les abonnements (streaming, téléphone, salle de sport, logiciels) s'additionnent vite. Bonnes pratiques : les relire chaque trimestre, ne garder qu'un service de streaming à la fois et alterner de mois en mois, vérifier les offres famille, résilier ce qui n'a pas servi depuis un mois. La loi permet de résilier en ligne en quelques clics les abonnements souscrits en ligne. La page Budget liste les abonnements, leur coût par an et les prochains prélèvements.",
  },
  {
    slug: "credit-immobilier",
    title: "Crédit immobilier et taux d'endettement",
    tags: "crédit immobilier prêt endettement mensualité 35 %",
    source: "Haut Conseil de stabilité financière (HCSF)",
    body:
      "Les banques limitent le taux d'endettement à 35 % des revenus nets, assurance de l'emprunteur comprise, et la durée à 25 ans (27 ans dans certains cas pour le neuf). Le taux d'endettement se calcule ainsi : mensualités de tous les crédits divisées par les revenus nets mensuels. Dans Central Finance, un crédit est un compte au solde négatif ; relié à un bien, il permet de voir la part du bien réellement possédée (valeur du bien moins capital restant dû).",
  },
  {
    slug: "estimation-immobiliere",
    title: "Comment Central Finance estime un bien immobilier",
    tags: "immobilier estimation prix m2 dvf commune",
    source: "Terralyse, d'après DVF (DGFiP)",
    body:
      "L'estimation part du prix médian au m² des ventes de logements anciens dans la commune la dernière année (données DVF des notaires, agrégées par Terralyse). Elle applique ensuite des ajustements : à rénover −15 %, refait à neuf +10 %, balcon, terrasse ou jardin +5 %, DPE F ou G −10 %. La fourchette est de ±10 % (±15 % avec peu de ventes, ±20 % quand on utilise le prix du département). C'est un ordre de grandeur, pas une expertise : un agent immobilier ou un notaire donnera une valeur plus précise.",
  },
  {
    slug: "utiliser-central-finance",
    title: "Utiliser Central Finance",
    tags: "aide mode d'emploi saisie soldes budget objectifs application",
    body:
      "Accueil : patrimoine net, évolution, pistes du mois, budget du mois, objectifs d'épargne ; en choisissant un membre, les jauges montrent le remplissage du Livret A, du LDDS, du LEP et du PEA. Budget : ajouter une dépense ou une entrée d'argent, voir les dépenses par catégorie et les plafonds, les abonnements et les prochains prélèvements. Patrimoine : la liste des comptes, les biens immobiliers avec leur estimation, et « Saisir les soldes » pour mettre à jour chaque compte une fois par mois. Pistes : des idées calculées à partir des revenus, du budget et des soldes. Foyer : revenus et réglages de chaque membre ; l'administrateur y invite les membres, y saisit les nouveaux taux des livrets et y relit les questions posées à l'assistant.",
  },
];
