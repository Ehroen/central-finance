import { searchCommunes } from "@/lib/server/dvf";

/** GET /api/communes?q=lyon : prix médian au m² des communes qui correspondent. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  try {
    const communes = await searchCommunes(q);
    return Response.json({ communes });
  } catch (err) {
    return Response.json(
      { communes: [], error: `Les prix par commune ne sont pas disponibles (${err instanceof Error ? err.message : "erreur inconnue"}). Vérifie la connexion internet, ou saisis un prix au m² à la main.` },
      { status: 503 },
    );
  }
}
