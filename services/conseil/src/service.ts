// Le service conseil sans HTTP : taux, seuils, pistes.

import { INITIAL_RULES, REGULATED_KINDS, RULES, RULE_IDS, ratesAt, type Advice, type Rate, type RateChange, type Rules } from "@cf/domain/advice";
import type { Insight } from "@cf/domain/insights";
import type { Data, RegulatedKind } from "@cf/domain/types";
import { HttpError, dataFile, isPrivileged, requireAdmin, type Caller } from "@cf/service-kit";
import { openDatabase, type Db } from "@cf/service-kit/db";
import { insights } from "./insights";
import { MIGRATIONS } from "./migrations";

export const openDb = (file = process.env.CF_CONSEIL_DB ?? dataFile("conseil.db")): Db => openDatabase(file, MIGRATIONS);

export type Sources = {
  /** Les données que l'appelant a le droit de voir, demandées aux autres services en son nom. */
  dataOf: (caller: Caller) => Promise<Data>;
  /** La date du jour (AAAA-MM-JJ). */
  today: () => string;
};

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v;
const between = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;

export class Conseil {
  constructor(
    private readonly conn: Db,
    private readonly sources: Sources,
  ) {}

  private history(): RateChange[] {
    const rows = this.conn.prepare("SELECT * FROM regulated_rates ORDER BY effective_from").all() as { kind: RegulatedKind; effective_from: string; rate: number; ceiling: number; source: string | null }[];
    const dates = [...new Set(rows.map((r) => r.effective_from))];
    return dates.map((from) => {
      const same = rows.filter((r) => r.effective_from === from);
      return { from, rates: Object.fromEntries(same.map((r) => [r.kind, { rate: r.rate, ceiling: r.ceiling }])) as Record<RegulatedKind, Rate>, source: same[0].source ?? undefined };
    });
  }

  /** Les mêmes taux et seuils pour tout le monde : ce ne sont pas des données personnelles. */
  settings(): Advice {
    const history = this.history();
    const saved = this.conn.prepare("SELECT id, value FROM rules").all() as { id: string; value: number }[];
    return { current: ratesAt(history, this.sources.today())!, history, rules: { ...INITIAL_RULES, ...Object.fromEntries(saved.map((r) => [r.id, r.value])) } };
  }

  /** Les pistes de l'appelant ; celles de tout le foyer pour l'admin. */
  async pistes(caller: Caller): Promise<Insight[]> {
    if (!isPrivileged(caller) && !caller.memberId) throw new HttpError(401, "Aucun membre connecté.");
    const { current, rules } = this.settings();
    return insights(await this.sources.dataOf(caller), isPrivileged(caller) ? null : caller.memberId, { rates: current.rates, rules });
  }

  /** Nouveaux taux à partir d'une date, passée ou à venir. La même date corrige ce qui était saisi. */
  saveRates(caller: Caller, input: Partial<RateChange> | null): Advice {
    requireAdmin(caller);
    const { from, rates } = input ?? {};
    if (!isDate(from)) throw new HttpError(400, "Choisis la date à partir de laquelle ces taux s'appliquent.");
    for (const kind of REGULATED_KINDS) {
      if (!between(rates?.[kind]?.rate, 0, 0.2)) throw new HttpError(400, "Un taux doit être entre 0 et 20 %.");
      if (!between(rates?.[kind]?.ceiling, 1, 1_000_000)) throw new HttpError(400, "Un plafond doit être plus grand que zéro.");
    }
    this.conn.transaction(() => {
      const insert = this.conn.prepare(
        "INSERT INTO regulated_rates (kind, effective_from, rate, ceiling) VALUES (?, ?, ?, ?) ON CONFLICT(kind, effective_from) DO UPDATE SET rate = excluded.rate, ceiling = excluded.ceiling, source = NULL",
      );
      for (const kind of REGULATED_KINDS) insert.run(kind, from, rates![kind].rate, rates![kind].ceiling);
    })();
    return this.settings();
  }

  /** Retire un changement saisi par erreur. Il reste toujours des taux en vigueur. */
  deleteRates(caller: Caller, from: unknown): Advice {
    requireAdmin(caller);
    const rest = this.history().filter((h) => h.from !== from);
    if (!ratesAt(rest, this.sources.today())) throw new HttpError(400, "Il faut garder au moins un taux déjà en vigueur.");
    this.conn.prepare("DELETE FROM regulated_rates WHERE effective_from = ?").run(from);
    return this.settings();
  }

  saveRules(caller: Caller, input: Partial<Rules> | null): Advice {
    requireAdmin(caller);
    const changed = RULE_IDS.filter((id) => input?.[id] !== undefined);
    if (changed.length === 0) throw new HttpError(400, "Aucun seuil à enregistrer.");
    for (const id of changed) if (!between(input![id], 0, RULES[id].unit === "part" ? 1 : 1_000_000)) throw new HttpError(400, `Valeur impossible pour « ${RULES[id].label} ».`);
    this.conn.transaction(() => {
      const save = this.conn.prepare("INSERT INTO rules (id, value) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET value = excluded.value");
      for (const id of changed) save.run(id, input![id]);
    })();
    return this.settings();
  }
}
