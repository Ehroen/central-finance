// Le service patrimoine sans HTTP : lecture, actions.

import type { Action } from "@cf/domain/actions";
import { HttpError, type Caller } from "@cf/service-kit";
import { clearAccounts, getMeta, loadAccounts, loadLegacyProperties, setMeta, writeAccounts, type Db } from "./db";
import { applyToAccounts, assertCanWrite, visibleAccounts } from "./domain";

/** Prévient les services qui gardent un lien vers un compte, juste avant de le supprimer. */
export type AccountLinks = (accountId: string) => Promise<void>;

export class Patrimoine {
  constructor(
    private readonly conn: Db,
    private readonly forgetAccount: AccountLinks,
  ) {}

  async snapshot(caller: Caller) {
    return { accounts: visibleAccounts(loadAccounts(this.conn), caller), demo: getMeta(this.conn, "demo") === "1" };
  }

  /** Pour la reprise par le service immobilier. */
  async legacyProperties() {
    const ids = new Set(loadAccounts(this.conn).map((a) => a.id));
    // Un crédit supprimé, ou jamais repris, n'est plus relié au bien.
    return { properties: loadLegacyProperties(this.conn).map((p) => ({ ...p, loanAccountId: ids.has(p.loanAccountId ?? "") ? p.loanAccountId : undefined })) };
  }

  async run(caller: Caller, action: Action) {
    if (action.type === "deleteAccount") await this.beforeDelete(caller, action);
    this.conn.transaction(() => {
      const before = loadAccounts(this.conn);
      assertCanWrite(before, caller, action);
      const after = applyToAccounts(before, action);
      if (action.type === "resetDemo" || action.type === "importData" || action.type === "startEmpty") {
        clearAccounts(this.conn);
        writeAccounts(this.conn, [], after);
        setMeta(this.conn, "demo", action.type === "resetDemo" ? "1" : "0");
      } else {
        writeAccounts(this.conn, before, after);
        setMeta(this.conn, "demo", "0");
      }
    })();
  }

  /** Les liens d'abord : si un service ne répond pas, rien n'est supprimé et on peut réessayer. */
  private async beforeDelete(caller: Caller, action: Extract<Action, { type: "deleteAccount" }>) {
    const accounts = loadAccounts(this.conn);
    assertCanWrite(accounts, caller, action);
    if (!accounts.some((a) => a.id === action.accountId)) return;
    try {
      await this.forgetAccount(action.accountId);
    } catch (err) {
      throw new HttpError(503, `Le compte n'a pas été supprimé : il est encore relié à d'autres données (${err instanceof Error ? err.message : err}).`);
    }
  }
}
