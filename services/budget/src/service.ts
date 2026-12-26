// Le service budget sans HTTP : reprise, lecture, actions.

import type { Action } from "@cf/domain/actions";
import type { BudgetData } from "@cf/domain/types";
import { HttpError, type Caller } from "@cf/service-kit";
import { EMPTY, clearBudget, detachAccount, getMeta, loadBudget, setMeta, writeBudget, type Db } from "./db";
import { applyToBudget, assertCanWrite, onlyMembers, visibleBudget } from "./domain";

/** Budget de l'ancienne base unique. demo : personne n'y a rien saisi. members : le foyer actuel. */
export type LegacySource = () => Promise<{ budget: BudgetData; demo: boolean; members: string[] }>;

export class Budget {
  private ready: Promise<void> | null = null;

  constructor(
    private readonly conn: Db,
    private readonly legacy: LegacySource,
  ) {}

  /** Au premier lancement, reprend le budget de l'ancienne base. */
  private init(): Promise<void> {
    this.ready ??= (async () => {
      if (getMeta(this.conn, "initialized") === "1") return;
      const { budget, demo, members } = await this.legacy();
      this.conn.transaction(() => {
        // Tout ce qui a été saisi est repris. Des données de démonstration ne le sont que si
        // le foyer est bien celui de la démonstration (d'anciennes versions les créaient seules).
        writeBudget(this.conn, EMPTY, demo ? onlyMembers(budget, members) : budget);
        setMeta(this.conn, "initialized", "1");
      })();
    })().catch((err) => {
      this.ready = null;
      throw new HttpError(503, `Budget : reprise des données impossible (${err instanceof Error ? err.message : err}).`);
    });
    return this.ready;
  }

  async snapshot(caller: Caller): Promise<BudgetData> {
    await this.init();
    return visibleBudget(loadBudget(this.conn), caller);
  }

  async run(caller: Caller, action: Action) {
    await this.init();
    this.conn.transaction(() => {
      const before = loadBudget(this.conn);
      assertCanWrite(before, caller, action);
      const after = applyToBudget(before, action);
      if (action.type === "resetDemo" || action.type === "importData" || action.type === "startEmpty") {
        clearBudget(this.conn);
        writeBudget(this.conn, EMPTY, after);
      } else {
        writeBudget(this.conn, before, after);
      }
    })();
  }

  /** Le service patrimoine supprime un compte. Peut être rappelé sans risque. */
  async accountDeleted(accountId: string) {
    await this.init();
    detachAccount(this.conn, accountId);
  }
}
