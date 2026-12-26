import { Dashboard } from "@/components/dashboard/dashboard";

// La page attend les données de la personne connectée (DataGate) : rien à afficher avant.
export const instant = false;

export default function HomePage() {
  return <Dashboard />;
}
