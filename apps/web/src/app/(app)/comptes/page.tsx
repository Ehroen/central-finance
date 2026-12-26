import { Comptes } from "@/components/comptes/comptes";

// La page attend les données de la personne connectée (DataGate) : rien à afficher avant.
export const instant = false;

export default function Page() {
  return <Comptes />;
}
