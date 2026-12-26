// Le service patrimoine sans HTTP : lecture, actions, premier remplissage.

import type { Action } from "@cf/domain/actions";
import type { Account } from "@cf/domain/types";
import { HttpError, type Caller } from "@cf/service-kit";
import { clearAccounts, countAccounts, getMeta, loadAccounts, setMeta, writeAccounts, type Db } from "./db";
import { applyToAccounts, assertCanWrite, visibleAccounts } from "./domain";

/** Comptes de l'ancienne base unique, à reprendre au premier lancement (null si aucun). */
export type LegacySource = () => Promise<{ accounts: Account[]; demo: boolean } | null>;

export class Patrimoine {
  private ready: Promise<void> | null = null;

  constructor(
    private readonly conn: Db,
    private readonly legacy: LegacySource,
  ) {}

  /** Au premier lancement : reprend les comptes de l'ancienne base s'il y en a, sinon démarre vide. */
  private init(): Promise<void> {
    this.ready ??= (async () => {
      if (getMeta(this.conn, "initialized") === "1") return;
      const old = countAccounts(this.conn) === 0 ? await this.legacy() : null;
      this.conn.transaction(() => {
        if (old?.accounts.length) {
          writeAccounts(this.conn, [], old.accounts);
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

  async run(caller: Caller, action: Action) {
    await this.init();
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
}
