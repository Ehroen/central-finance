// Le service patrimoine sans HTTP : lecture, actions, premier remplissage.

import type { Action } from "@cf/domain/actions";
import type { Account } from "@cf/domain/types";
import { HttpError, type Caller } from "@cf/service-kit";
import { clearAccounts, countAccounts, getMeta, loadAccounts, loadLegacyProperties, setMeta, writeAccounts, writeLegacyProperties, type Db } from "./db";
import { applyToAccounts, assertCanWrite, visibleAccounts } from "./domain";

/** Comptes de l'ancienne base unique, à reprendre au premier lancement (null si aucun). */
export type LegacySource = () => Promise<{ accounts: Account[]; demo: boolean } | null>;

/** Prévient les services qui gardent un lien vers un compte, juste avant de le supprimer. */
export type AccountLinks = (accountId: string) => Promise<void>;

export class Patrimoine {
  private ready: Promise<void> | null = null;

  constructor(
    private readonly conn: Db,
    private readonly legacy: LegacySource,
    private readonly forgetAccount: AccountLinks,
  ) {}

  /** Au premier lancement : reprend les comptes de l'ancienne base s'il y en a, sinon démarre vide. */
  private init(): Promise<void> {
    this.ready ??= (async () => {
      if (getMeta(this.conn, "initialized") === "1") return;
      const old = countAccounts(this.conn) === 0 ? await this.legacy() : null;
      this.conn.transaction(() => {
        if (old?.accounts.length) {
          writeAccounts(this.conn, [], old.accounts);
          writeLegacyProperties(this.conn, old.accounts);
          setMeta(this.conn, "demo", old.demo ? "1" : "0");
        }
        setMeta(this.conn, "initialized", "1");
      })();
    })().catch((err) => {
      this.ready = null;
      throw new HttpError(503, `Patrimoine : reprise des comptes impossible (${err instanceof Error ? err.message : err}).`);
    });
    return this.ready;
  }

  async snapshot(caller: Caller) {
    await this.init();
    return { accounts: visibleAccounts(loadAccounts(this.conn), caller), demo: getMeta(this.conn, "demo") === "1" };
  }

  /** Pour la reprise par le service immobilier. */
  async legacyProperties() {
    await this.init();
    const ids = new Set(loadAccounts(this.conn).map((a) => a.id));
    // Un crédit supprimé, ou jamais repris, n'est plus relié au bien.
    return { properties: loadLegacyProperties(this.conn).map((p) => ({ ...p, loanAccountId: ids.has(p.loanAccountId ?? "") ? p.loanAccountId : undefined })) };
  }

  async run(caller: Caller, action: Action) {
    await this.init();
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
