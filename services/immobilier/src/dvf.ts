// Prix immobilier par commune : jeu de données « Prix immobilier par commune,
// ventes 2014 à 2025 (DVF), millésime 2026 » publié par Terralyse sur data.gouv.fr
// (Licence Ouverte 2.0, « Source : Terralyse »). Le fichier de synthèse (environ
// 1 Mo) est téléchargé au premier appel, puis gardé en mémoire et sur disque
// (data/cache/) pour fonctionner ensuite hors ligne.
// Nouveau millésime : changer DATASET_API, RESOURCE_ID et CACHE_FILE, puis utiliser
// « Réestimer tous les biens » sur la page Immobilier.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { HttpError, dataFile } from "@cf/service-kit";
import { normalize, type CommunePrice } from "@cf/domain/estimation";

const DATASET_API = "https://www.data.gouv.fr/api/1/datasets/prix-immobilier-par-commune-ventes-2014-a-2025-dvf-millesime-2026/";
const RESOURCE_ID = "aa4f7596-f5e5-43df-b802-78478f8cc68d";
const CACHE_FILE = dataFile("cache/prix-communes-2026.json");

const TIMEOUT = 20_000;

type Indexed = CommunePrice & { key: string };

let loading: Promise<Indexed[]> | null = null;

export function loadCommunes(): Promise<Indexed[]> {
  if (!loading) {
    loading = load().catch((err) => {
      loading = null;
      throw new HttpError(
        503,
        `Les prix par commune ne sont pas disponibles (${err instanceof Error ? err.message : "erreur inconnue"}). Vérifie la connexion internet, ou saisis un prix au m² à la main.`,
      );
    });
  }
  return loading;
}

async function load(): Promise<Indexed[]> {
  try {
    const cached = JSON.parse(await readFile(CACHE_FILE, "utf8")) as CommunePrice[];
    return index(cached);
  } catch {
    // Pas encore de cache : on télécharge.
  }
  const meta = (await (await fetch(DATASET_API, { signal: AbortSignal.timeout(TIMEOUT) })).json()) as { resources: { id: string; url: string }[] };
  const resource = meta.resources.find((r) => r.id === RESOURCE_ID);
  if (!resource) throw new Error("Fichier de synthèse introuvable sur data.gouv.fr");
  const res = await fetch(resource.url, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status})`);
  const communes = parseSynthese(await res.text());
  await mkdir(path.dirname(CACHE_FILE), { recursive: true });
  await writeFile(CACHE_FILE, JSON.stringify(communes));
  return index(communes);
}

function index(list: CommunePrice[]): Indexed[] {
  return list.map((c) => ({ ...c, key: normalize(c.name) }));
}

/** Lit le CSV de synthèse (séparateur virgule, champs éventuellement entre guillemets). */
export function parseSynthese(csv: string): CommunePrice[] {
  const rows = parseCsv(csv.replace(/^﻿/, ""));
  const header = rows[0] ?? [];
  const col = (name: string) => header.indexOf(name);
  const c = {
    code: col("code_insee"),
    name: col("commune"),
    dep: col("departement"),
    year: col("annee_derniere"),
    price: col("prix_m2_median_derniere_annee"),
    sales: col("ventes_derniere_annee"),
    evo: col("evolution_2021_pct"),
    depPrice: col("prix_m2_median_departement"),
  };
  if (c.code < 0 || c.name < 0 || c.price < 0) throw new Error("Colonnes inattendues dans le fichier de prix");
  const num = (v: string | undefined) => (v === undefined || v.trim() === "" ? null : Number(v));
  return rows
    .slice(1)
    .filter((r) => r.length > 1 && r[c.code])
    .map((r) => ({
      code: r[c.code],
      name: r[c.name],
      departement: r[c.dep] ?? "",
      pricePerM2: num(r[c.price]),
      year: num(r[c.year]) ?? 2025,
      sales: num(r[c.sales]) ?? 0,
      evolution2021: num(r[c.evo]),
      departementPricePerM2: num(r[c.depPrice]),
    }));
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const withoutKey = ({ key: _key, ...c }: Indexed): CommunePrice => c; // eslint-disable-line @typescript-eslint/no-unused-vars

/** Le prix d'une commune d'après son code INSEE. */
export async function communeByCode(code: string): Promise<CommunePrice | undefined> {
  const found = (await loadCommunes()).find((c) => c.code.toLowerCase() === code.toLowerCase());
  return found && withoutKey(found);
}

export async function searchCommunes(query: string, limit = 8): Promise<CommunePrice[]> {
  const q = normalize(query);
  if (q.length < 2) return [];
  const all = await loadCommunes();
  if (/^\d[\dab]\d{3}$/.test(q)) {
    const byCode = await communeByCode(q);
    if (byCode) return [byCode];
  }
  const starts = all.filter((c) => c.key.startsWith(q));
  const contains = all.filter((c) => !c.key.startsWith(q) && c.key.includes(q));
  return [...starts, ...contains]
    .sort((a, b) => Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)) || b.sales - a.sales)
    .slice(0, limit)
    .map(withoutKey);
}
