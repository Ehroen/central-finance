import { connection } from "next/server";
import { getMeta, loadData } from "@/lib/server/db";

/** GET /api/data : toutes les données du foyer, lues dans la base SQLite. */
export async function GET() {
  // better-sqlite3 est synchrone : sans ceci, la lecture serait figée au moment du build.
  await connection();
  try {
    const data = loadData();
    return Response.json({ data, demo: getMeta("demo") === "1" });
  } catch (err) {
    return Response.json({ error: `Base de données illisible (${err instanceof Error ? err.message : "erreur inconnue"}).` }, { status: 500 });
  }
}
