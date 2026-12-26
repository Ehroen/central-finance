import { averageBefore, budgetAmounts, goalProgress, hasBudget, split, subscriptionsOf, subscriptionsMonthly } from "./budget";
import { accountsFor, balanceAt, latestMonth, type Scope } from "./portfolio";
import { REGULATED } from "./regulated-rates";
import { BUDGET_CATEGORIES, monthlyCost, type Account, type Data, type Member } from "./types";

// Pistes v1 : des règles simples et expliquées, calculées à partir du revenu,
// du budget, des abonnements et des soldes. Ce sont des pistes informatives,
// pas des conseils en investissement (voir la fiche de cadrage).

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

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("fr-FR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmt = (v: number) => euro.format(Math.round(v));
const pct = (v: number) => percent.format(v);

const LIQUID = new Set(["epargne-reglementee", "livret", "courant"]);

function memberInsights(data: Data, member: Member): Insight[] {
  const month = latestMonth(data);
  const own = accountsFor(data, member.id).filter((a) => a.owners.length === 1);
  const bal = (a: Account) => balanceAt(a, month);
  const find = (kind: keyof typeof REGULATED) => own.find((a) => a.regulated === kind);
  const lep = find("lep");
  const livretA = find("livret-a");
  const ldds = find("ldds");
  const courant = own.find((a) => a.category === "courant");
  const pea = own.find((a) => a.category === "bourse" && a.name.toUpperCase().includes("PEA"));
  const out: Insight[] = [];
  const id = (k: string) => `${member.id}-${k}`;
  const who = member.name;

  // Dépenses mensuelles : le budget saisi s'il existe, sinon 70 % du revenu.
  const budgetKnown = hasBudget(data, member.id, month);
  const spentBudget = Object.values(budgetAmounts(data, member.id, month)).reduce((s, v) => s + (v ?? 0), 0);
  const subs = subscriptionsMonthly(data, member.id);
  const monthlySpend = budgetKnown ? spentBudget + subs : member.monthlyIncome * 0.7;
  const capacity = member.monthlyIncome - monthlySpend;

  // 1. Épargne de précaution.
  const liquid = own.filter((a) => LIQUID.has(a.category)).reduce((s, a) => s + Math.max(0, bal(a)), 0);
  const target = monthlySpend * member.emergencyMonths;
  const cushionOk = liquid >= target;
  if (member.monthlyIncome > 0 && !cushionOk) {
    const gap = target - liquid;
    const perMonth = capacity > 0 ? Math.min(gap, capacity) : 0;
    out.push({
      id: id("precaution"),
      memberId: member.id,
      topic: "epargne",
      title: `Épargne de précaution de ${who} : il manque ${fmt(gap)}`,
      detail: `Objectif de ${member.emergencyMonths} mois de dépenses, soit ${fmt(target)}. ${perMonth > 0 ? `En versant ${fmt(perMonth)} par mois sur un livret, c'est atteint en ${Math.ceil(gap / perMonth)} mois.` : "Le budget actuel ne laisse pas de marge : commencer par réduire les dépenses."}`,
      priority: 90,
    });
  }

  // 2. Le LEP rapporte plus que le Livret A.
  if (lep) {
    const room = REGULATED.lep.ceiling - bal(lep);
    const movable = Math.min(room, livretA ? bal(livretA) : 0);
    if (room > 0) {
      out.push({
        id: id("lep"),
        memberId: member.id,
        topic: "epargne",
        title: `LEP de ${who} : ${fmt(room)} de place`,
        detail: `${pct(REGULATED.lep.rate)} contre ${pct(REGULATED["livret-a"].rate)} sur le Livret A. ${movable > 0 ? `Y transférer ${fmt(movable)} depuis le Livret A.` : "À remplir en priorité."}`,
        yearlyGain: movable > 0 ? Math.round(movable * (REGULATED.lep.rate - REGULATED["livret-a"].rate)) : undefined,
        priority: 80,
      });
    }
  } else if (member.monthlyIncome > 0 && member.monthlyIncome <= 1700) {
    out.push({
      id: id("lep-eligible"),
      memberId: member.id,
      topic: "epargne",
      title: `${who} pourrait avoir droit au LEP`,
      detail: `Le LEP rapporte ${pct(REGULATED.lep.rate)}, plafonné à ${fmt(REGULATED.lep.ceiling)}, sous conditions de revenus. À vérifier avec le revenu fiscal de référence.`,
      priority: 70,
    });
  }

  // 3. Livret A au plafond.
  if (livretA && bal(livretA) >= REGULATED["livret-a"].ceiling) {
    const lddsRoom = REGULATED.ldds.ceiling - (ldds ? bal(ldds) : 0);
    out.push({
      id: id("plafond"),
      memberId: member.id,
      topic: "epargne",
      title: `Livret A de ${who} au plafond`,
      detail:
        lddsRoom > 0
          ? `${fmt(REGULATED["livret-a"].ceiling)} atteints. Le LDDS, au même taux, a encore ${fmt(lddsRoom)} de place.`
          : `${fmt(REGULATED["livret-a"].ceiling)} atteints et LDDS plein : l'assurance-vie fonds euros prend le relais.`,
      priority: 50,
    });
  }

  // 4. Argent qui dort sur le compte courant.
  if (courant) {
    const idle = bal(courant) - member.idleThreshold;
    if (idle >= 1000) {
      out.push({
        id: id("dort"),
        memberId: member.id,
        topic: "epargne",
        title: `${fmt(idle)} dorment chez ${who}`,
        detail: `Au-delà du seuil de ${fmt(member.idleThreshold)} sur le compte courant. Sur un livret à ${pct(REGULATED["livret-a"].rate)} :`,
        yearlyGain: Math.round(idle * REGULATED["livret-a"].rate),
        priority: 60,
      });
    }
  }

  // 5. Placer la capacité d'épargne une fois la précaution en place.
  if (cushionOk && capacity >= 100) {
    out.push({
      id: id("placer"),
      memberId: member.id,
      topic: "placement",
      title: `${who} peut placer environ ${fmt(capacity)} par mois`,
      detail: pea
        ? "L'épargne de précaution est en place : un versement programmé sur le PEA, en ETF diversifiés, sert le long terme."
        : "L'épargne de précaution est en place : ouvrir un PEA pour prendre date fiscalement, puis y verser chaque mois.",
      priority: 40,
    });
  }

  // 6. Budget : envies et taux d'épargne, d'après la règle 50 / 30 / 20.
  if (budgetKnown && member.monthlyIncome > 0) {
    const s = split(data, member.id, month);
    if (s.ratios.envies > 0.3) {
      const excess = s.envies - member.monthlyIncome * 0.3;
      out.push({
        id: id("envies"),
        memberId: member.id,
        topic: "budget",
        title: `Envies à ${pct(s.ratios.envies)} du revenu de ${who}`,
        detail: `La règle 50 / 30 / 20 vise 30 %. Revenir à ce niveau libérerait ${fmt(excess)} par mois.`,
        yearlyGain: Math.round(excess * 12),
        priority: 55,
      });
    }
    if (s.ratios.epargne < 0.1) {
      out.push({
        id: id("taux"),
        memberId: member.id,
        topic: "budget",
        title: `Taux d'épargne de ${who} : ${pct(s.ratios.epargne)}`,
        detail: "Moins de 10 % du revenu mis de côté ce mois-ci. Les postes les plus lourds sont dans la roue budgétaire.",
        priority: 65,
      });
    }
  }

  // 6 bis. Plafonds dépassés et dépenses inhabituelles, comme les alertes des applis de budget.
  if (budgetKnown) {
    const spent = budgetAmounts(data, member.id, month);
    for (const c of BUDGET_CATEGORIES) {
      const value = spent[c.id] ?? 0;
      const cap = member.budgetTargets?.[c.id];
      if (cap && value > cap) {
        out.push({
          id: id(`plafond-${c.id}`),
          memberId: member.id,
          topic: "budget",
          title: `${c.label} : plafond dépassé de ${fmt(value - cap)}`,
          detail: `${who} a dépensé ${fmt(value)} pour un plafond de ${fmt(cap)} ce mois-ci.`,
          priority: 70,
        });
        continue;
      }
      const avg = averageBefore(data, member.id, month, c.id);
      if (avg !== null && avg > 0 && value > avg * 1.4 && value - avg >= 60) {
        out.push({
          id: id(`hausse-${c.id}`),
          memberId: member.id,
          topic: "budget",
          title: `${c.label} : ${fmt(value - avg)} de plus que d'habitude`,
          detail: `${fmt(value)} ce mois-ci contre ${fmt(avg)} en moyenne sur les mois précédents (${who}).`,
          priority: 50,
        });
      }
    }
  }

  // 6 ter. Objectifs d'épargne en retard sur la capacité d'épargne.
  for (const g of data.goals.filter((x) => x.memberId === member.id)) {
    const p = goalProgress(data, g);
    if (p.perMonth && capacity > 0 && p.perMonth > capacity) {
      out.push({
        id: id(`objectif-${g.id}`),
        memberId: member.id,
        topic: "epargne",
        title: `Objectif « ${g.name} » : ${fmt(p.perMonth)} par mois nécessaires`,
        detail: `C'est plus que la capacité d'épargne actuelle de ${who} (${fmt(capacity)}). Repousser l'échéance ou revoir le montant.`,
        priority: 60,
      });
    }
  }

  // 7. Abonnements : doublons et poids dans le revenu.
  const mySubs = subscriptionsOf(data, member.id);
  const streaming = mySubs.filter((s) => s.category === "streaming");
  if (streaming.length >= 2) {
    const costs = streaming.map(monthlyCost);
    const saving = costs.reduce((a, b) => a + b, 0) - Math.max(...costs);
    out.push({
      id: id("streaming"),
      memberId: member.id,
      topic: "abonnements",
      title: `${streaming.length} services de streaming chez ${who}`,
      detail: `${streaming.map((s) => s.name).join(", ")}. En garder un seul, ou les alterner de mois en mois :`,
      yearlyGain: Math.round(saving * 12),
      priority: 58,
    });
  }
  if (member.monthlyIncome > 0 && subs / member.monthlyIncome > 0.05) {
    out.push({
      id: id("abos"),
      memberId: member.id,
      topic: "abonnements",
      title: `Abonnements : ${fmt(subs)} par mois pour ${who}`,
      detail: `Soit ${pct(subs / member.monthlyIncome)} du revenu et ${fmt(subs * 12)} par an. Faire le tri une fois par trimestre.`,
      priority: 35,
    });
  }

  return out;
}

export function insights(data: Data, scope: Scope): Insight[] {
  const members = scope === null ? data.members : data.members.filter((m) => m.id === scope);
  return members.flatMap((m) => memberInsights(data, m)).sort((a, b) => b.priority - a.priority || (b.yearlyGain ?? 0) - (a.yearlyGain ?? 0));
}
