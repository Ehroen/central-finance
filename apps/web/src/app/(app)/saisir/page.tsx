import { Saisie } from "@/components/saisie/saisie";

// La page attend les données de la personne connectée (DataGate) : rien à afficher avant.
export const instant = false;

export default function Page() {
  return <Saisie />;
}
