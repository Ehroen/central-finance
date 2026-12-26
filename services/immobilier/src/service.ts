// Le service immobilier sans HTTP : reprise, lecture, modification, estimation.

import { EMPTY_DATA, applyAction, type Action, type PropertyInput } from "@cf/domain/actions";
import { estimate, toHistory, type CommunePrice } from "@cf/domain/estimation";
import type { Property } from "@cf/domain/types";
import { HttpError, isPrivileged, requireAdmin, type Caller } from "@cf/service-kit";
import { clearProperties, findProperty, forgetAccount, getMeta, loadProperties, setMeta, writeEstimate, writeProperty, type Db } from "./db";
import { assertLoan, assertOwns, checkProperty, type VisibleAccount } from "./domain";

export type Sources = {
  /** Les biens que gardait le service patrimoine, à reprendre au premier lancement. */
  legacy: () => Promise<Property[]>;
  /** Les comptes que l'appelant a le droit de voir (service patrimoine). */
  accountsOf: (caller: Caller) => Promise<VisibleAccount[]>;
  /** Le prix d'une commune ; échoue si le jeu de données n'est pas disponible. */
  commune: (code: string) => Promise<CommunePrice | undefined>;
  /** Le mois en cours (AAAA-MM-01). */
  month: () => string;
};

export class Immobilier {
  private ready: Promise<void> | null = null;

  constructor(
    private readonly conn: Db,
    private readonly sources: Sources,
  ) {}

  /** Au premier lancement, reprend les biens que gardait patrimoine. */
  private init(): Promise<void> {
    this.ready ??= (async () => {
      if (getMeta(this.conn, "initialized") === "1") return;
      const old = await this.sources.legacy();
      this.conn.transaction(() => {
        for (const p of old) writeProperty(this.conn, p);
        setMeta(this.conn, "initialized", "1");
      })();
    })().catch((err) => {
      this.ready = null;
      throw new HttpError(503, `Immobilier : reprise des biens impossible (${err instanceof Error ? err.message : err}).`);
    });
    return this.ready;
  }

  /** Un membre voit les biens dont il est titulaire ; l'admin voit tout. */
  async snapshot(caller: Caller): Promise<{ properties: Property[] }> {
    await this.init();
    if (isPrivileged(caller)) return { properties: loadProperties(this.conn) };
    const mine = new Set((await this.sources.accountsOf(caller)).map((a) => a.id));
    return { properties: loadProperties(this.conn).filter((p) => mine.has(p.accountId)) };
  }

  async run(caller: Caller, action: Action) {
    await this.init();
    switch (action.type) {
      case "saveProperty":
        return this.save(caller, action.accountId, action.property);
      case "resetDemo":
      case "startEmpty":
      case "importData": {
        requireAdmin(caller);
        const { accounts } = applyAction(EMPTY_DATA, action);
        this.conn.transaction(() => {
          clearProperties(this.conn);
          for (const a of accounts) if (a.property) writeProperty(this.conn, { ...a.property, accountId: a.id });
        })();
        return;
      }
      default:
        throw new HttpError(400, `Action non gérée par le service immobilier : ${action.type}.`);
    }
  }

  private async save(caller: Caller, accountId: string, input: PropertyInput) {
    const property = checkProperty(input);
    const accounts = await this.sources.accountsOf(caller);
    assertOwns(accounts, caller, accountId);
    const old = findProperty(this.conn, accountId);
    assertLoan(accounts, property, old);
    // Le prix de la commune vient du jeu de données, jamais du navigateur. Sans internet, on garde celui qu'on avait.
    const known = old?.communeCode === property.communeCode ? old?.commune : undefined;
    const commune = property.communeCode ? (await this.sources.commune(property.communeCode).catch(() => undefined)) ?? known : undefined;
    writeProperty(this.conn, { ...property, commune, accountId });
  }

  /** Estime un bien avec les prix du moment et l'ajoute à son historique. */
  async estimate(caller: Caller, accountId: string): Promise<{ property: Property }> {
    await this.init();
    assertOwns(await this.sources.accountsOf(caller), caller, accountId);
    const property = findProperty(this.conn, accountId);
    if (!property) throw new HttpError(400, "Complète d'abord les détails de ce bien.");
    if (!(await this.compute(property))) throw new HttpError(400, "Pas de prix pour estimer ce bien : choisis sa commune dans la liste, ou saisis un prix au m².");
    return { property: findProperty(this.conn, accountId)! };
  }

  /** Refait l'estimation de tous les biens, par exemple quand de nouveaux prix sont publiés. */
  async estimateAll(caller: Caller): Promise<{ properties: Property[] }> {
    requireAdmin(caller);
    await this.init();
    let failure: unknown;
    for (const p of loadProperties(this.conn)) await this.compute(p).catch((err) => (failure = err));
    if (failure) throw failure;
    return { properties: loadProperties(this.conn) };
  }

  /** Calcule et enregistre ; false s'il n'y a aucun prix sur lequel s'appuyer. */
  private async compute(p: Property): Promise<boolean> {
    let commune = p.commune;
    // Un prix saisi à la main passe devant : inutile d'aller chercher celui de la commune.
    if (p.communeCode && !p.manualPricePerM2) {
      try {
        commune = (await this.sources.commune(p.communeCode)) ?? commune;
      } catch (err) {
        if (!commune) throw err;
      }
    }
    const result = estimate(p, { commune, manualPricePerM2: p.manualPricePerM2 });
    if (!result) return false;
    this.conn.transaction(() => {
      const current = findProperty(this.conn, p.accountId);
      if (!current) return; // supprimé pendant la recherche du prix
      writeProperty(this.conn, { ...current, commune });
      writeEstimate(this.conn, p.accountId, toHistory(result, this.sources.month()));
    })();
    return true;
  }

  /** Le service patrimoine supprime un compte. Peut être rappelé sans risque. */
  async accountDeleted(accountId: string) {
    await this.init();
    forgetAccount(this.conn, accountId);
  }
}
