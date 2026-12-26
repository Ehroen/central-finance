import type { Rate, Rules } from "@cf/domain/advice";
import { averageBefore, budgetAmounts, goalProgress, hasBudget, split, subscriptionsOf, subscriptionsMonthly } from "@cf/domain/budget";
import { formatRate } from "@cf/domain/format";
import type { Insight } from "@cf/domain/insights";
import { accountsFor, balanceAt, latestMonth, type Scope } from "@cf/domain/portfolio";
import { BUDGET_CATEGORIES, monthlyCost, type Account, type Data, type Member, type RegulatedKind } from "@cf/domain/types";

// Pistes v1 : des règles simples et expliquées, calculées à partir du revenu,
// du budget, des abonnements et des soldes. Ce sont des pistes informatives,
// pas des conseils en investissement (voir la fiche de cadrage).

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("fr-FR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmt = (v: number) => euro.format(Math.round(v));
const pct = (v: number) => percent.format(v);

/** Un seuil rond : 30 %, pas 30,0 %. */
const share = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString("fr-FR")} %`;

const LIQUID = new Set(["epargne-reglementee", "livret", "courant"]);

/** Les taux en vigueur et les seuils, gardés dans la base du service. */
export type Settings = { rates: Record<RegulatedKind, Rate>; rules: Rules };

function memberInsights(data: Data, member: Member, { rates, rules }: Settings): Insight[] {
  const month = latestMonth(data);
  const own = accountsFor(data, member.id).filter((a) => a.owners.length === 1);
  const bal = (a: Account) => balanceAt(a, month);
  const find = (kind: RegulatedKind) => own.find((a) => a.regulated === kind);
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
    const room = rates.lep.ceiling - bal(lep);
    const movable = Math.min(room, livretA ? bal(livretA) : 0);
    if (room > 0) {
      out.push({
        id: id("lep"),
        memberId: member.id,
        topic: "epargne",
        title: `LEP de ${who} : ${fmt(room)} de place`,
        detail: `${formatRate(rates.lep.rate)} contre ${formatRate(rates["livret-a"].rate)} sur le Livret A. ${movable > 0 ? `Y transférer ${fmt(movable)} depuis le Livret A.` : "À remplir en priorité."}`,
        yearlyGain: movable > 0 ? Math.round(movable * (rates.lep.rate - rates["livret-a"].rate)) : undefined,
        priority: 80,
      });
    }
  } else if (member.monthlyIncome > 0 && member.monthlyIncome <= rules.lepMaxIncome) {
    out.push({
      id: id("lep-eligible"),
      memberId: member.id,
      topic: "epargne",
      title: `${who} pourrait avoir droit au LEP`,
      detail: `Le LEP rapporte ${formatRate(rates.lep.rate)}, plafonné à ${fmt(rates.lep.ceiling)}, sous conditions de revenus. À vérifier avec le revenu fiscal de référence.`,
      priority: 70,
    });
  }

  // 3. Livret A au plafond.
  if (livretA && bal(livretA) >= rates["livret-a"].ceiling) {
    const lddsRoom = rates.ldds.ceiling - (ldds ? bal(ldds) : 0);
    out.push({
      id: id("plafond"),
      memberId: member.id,
      topic: "epargne",
      title: `Livret A de ${who} au plafond`,
      detail:
        lddsRoom > 0
          ? `${fmt(rates["livret-a"].ceiling)} atteints. Le LDDS${rates.ldds.rate === rates["livret-a"].rate ? ", au même taux," : ` (${formatRate(rates.ldds.rate)})`} a encore ${fmt(lddsRoom)} de place.`
          : `${fmt(rates["livret-a"].ceiling)} atteints et LDDS plein : l'assurance-vie fonds euros prend le relais.`,
      priority: 50,
    });
  }

  // 4. Argent qui dort sur le compte courant.
  if (courant) {
    const idle = bal(courant) - member.idleThreshold;
    if (idle >= rules.idleMin) {
      out.push({
        id: id("dort"),
        memberId: member.id,
        topic: "epargne",
        title: `${fmt(idle)} dorment chez ${who}`,
        detail: `Au-delà du seuil de ${fmt(member.idleThreshold)} sur le compte courant. Sur un livret à ${formatRate(rates["livret-a"].rate)} :`,
        yearlyGain: Math.round(idle * rates["livret-a"].rate),
        priority: 60,
      });
    }
  }

  // 5. Placer la capacité d'épargne une fois la précaution en place.
  if (cushionOk && capacity >= rules.investFrom) {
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
    if (s.ratios.envies > rules.wantsShare) {
      const excess = s.envies - member.monthlyIncome * rules.wantsShare;
      out.push({
        id: id("envies"),
        memberId: member.id,
        topic: "budget",
        title: `Envies à ${pct(s.ratios.envies)} du revenu de ${who}`,
        detail: `${rules.wantsShare === 0.3 ? "La règle 50 / 30 / 20 vise 30 %" : `Le repère du foyer est de ${share(rules.wantsShare)}`}. Revenir à ce niveau libérerait ${fmt(excess)} par mois.`,
        yearlyGain: Math.round(excess * 12),
        priority: 55,
      });
    }
    if (s.ratios.epargne < rules.savingsShare) {
      out.push({
        id: id("taux"),
        memberId: member.id,
        topic: "budget",
        title: `Taux d'épargne de ${who} : ${pct(s.ratios.epargne)}`,
        detail: `Moins de ${share(rules.savingsShare)} du revenu mis de côté ce mois-ci. Les postes les plus lourds sont dans la roue budgétaire.`,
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
      if (avg !== null && avg > 0 && value > avg * (1 + rules.unusualShare) && value - avg >= rules.unusualMin) {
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
  if (member.monthlyIncome > 0 && subs / member.monthlyIncome > rules.subscriptionsShare) {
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

export function insights(data: Data, scope: Scope, settings: Settings): Insight[] {
  const members = scope === null ? data.members : data.members.filter((m) => m.id === scope);
  return members.flatMap((m) => memberInsights(data, m, settings)).sort((a, b) => b.priority - a.priority || (b.yearlyGain ?? 0) - (a.yearlyGain ?? 0));
}
