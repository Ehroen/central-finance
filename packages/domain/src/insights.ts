// Une piste, telle que le service conseil la calcule et que le site l'affiche.

export type InsightTopic = "epargne" | "placement" | "budget" | "abonnements";

export const TOPIC_LABELS: Record<InsightTopic, string> = {
  epargne: "Épargne de précaution et livrets",
  placement: "Placer ce qui reste",
  budget: "Budget du mois",
  abonnements: "Abonnements",
};

export type Insight = {
  id: string;
  memberId: string;
  topic: InsightTopic;
  title: string;
  detail: string;
  /** Gain ou économie estimé par an, quand il se calcule simplement. */
  yearlyGain?: number;
  /** Plus c'est haut, plus la piste remonte. */
  priority: number;
};
