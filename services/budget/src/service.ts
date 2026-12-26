// Le service budget sans HTTP : lecture, actions.

import type { Action } from "@cf/domain/actions";
import type { BudgetData } from "@cf/domain/types";
import type { Caller } from "@cf/service-kit";
import { EMPTY, clearBudget, detachAccount, loadBudget, writeBudget, type Db } from "./db";
import { applyToBudget, assertCanWrite, visibleBudget } from "./domain";

export class Budget {
  constructor(private readonly conn: Db) {}

  async snapshot(caller: Caller): Promise<BudgetData> {
    return visibleBudget(loadBudget(this.conn), caller);
  }

  async run(caller: Caller, action: Action) {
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
    detachAccount(this.conn, accountId);
  }
}
