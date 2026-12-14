import { MEMBERS, type Account } from "./demo-data";
import { accountsFor, LAST, type Scope } from "./portfolio";
import { REGULATED } from "./regulated-rates";

// Pistes d'investissement v0 : des règles simples et expliquées.
// Ce sont des pistes informatives, pas des conseils en investissement
// (voir la fiche de cadrage, section « Cadre réglementaire »).

export type Insight = {
  id: string;
  memberId: string;
  title: string;
  detail: string;
  /** Gain annuel estimé en euros, quand il se calcule. */
  yearlyGain?: number;
};

const balance = (a: Account) => a.statements[LAST].balance;

function insightsForMember(memberId: string): Insight[] {
  const member = MEMBERS.find((m) => m.id === memberId);
  if (!member) return [];
  const own = accountsFor(memberId).filter((a) => a.owners.length === 1);
  const find = (kind: keyof typeof REGULATED) => own.find((a) => a.regulated === kind);
  const out: Insight[] = [];

  const lep = find("lep");
  const livretA = find("livret-a");
  const ldds = find("ldds");
  const courant = own.find((a) => a.category === "courant");

  // 1. Remplir le LEP avant le Livret A : il rapporte plus.
  if (lep && livretA) {
    const room = REGULATED.lep.ceiling - balance(lep);
    const movable = Math.min(room, balance(livretA));
    if (movable > 0) {
      const gain = movable * (REGULATED.lep.rate - REGULATED["livret-a"].rate);
      out.push({
        id: `${memberId}-lep`,
        memberId,
        title: `LEP de ${member.name} : ${fmt(room)} de place`,
        detail: `${pct(REGULATED.lep.rate)} contre ${pct(REGULATED["livret-a"].rate)} sur le Livret A.`,
        yearlyGain: Math.round(gain),
      });
    }
  }

  // 2. Livret A au plafond : orienter les versements vers le LDDS.
  if (livretA && balance(livretA) >= REGULATED["livret-a"].ceiling) {
    const lddsRoom = REGULATED.ldds.ceiling - (ldds ? balance(ldds) : 0);
    out.push({
      id: `${memberId}-plafond`,
      memberId,
      title: `Livret A de ${member.name} au plafond`,
      detail:
        lddsRoom > 0
          ? `${fmt(REGULATED["livret-a"].ceiling)} atteints. Le LDDS a encore ${fmt(lddsRoom)} de place.`
          : `${fmt(REGULATED["livret-a"].ceiling)} atteints, LDDS plein aussi : regarder l'assurance-vie fonds euros.`,
    });
  }

  // 3. Argent qui dort sur le compte courant.
  if (courant) {
    const idle = balance(courant) - member.idleThreshold;
    if (idle >= 1000) {
      out.push({
        id: `${memberId}-dort`,
        memberId,
        title: `${fmt(idle)} dorment chez ${member.name}`,
        detail: `Au-delà du seuil de ${fmt(member.idleThreshold)} sur le compte courant, placés sur un livret à ${pct(REGULATED["livret-a"].rate)}.`,
        yearlyGain: Math.round(idle * REGULATED["livret-a"].rate),
      });
    }
  }

  return out;
}

export function insights(scope: Scope): Insight[] {
  const ids = scope === null ? MEMBERS.map((m) => m.id) : [scope];
  return ids
    .flatMap(insightsForMember)
    .sort((a, b) => (b.yearlyGain ?? 0) - (a.yearlyGain ?? 0));
}

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("fr-FR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmt = (v: number) => euro.format(v);
const pct = (v: number) => percent.format(v);
