import { Budget } from "@/components/budget/budget";

// La page attend les données de la personne connectée (DataGate) : rien à afficher avant.
export const instant = false;

export default function Page() {
  return <Budget />;
}
