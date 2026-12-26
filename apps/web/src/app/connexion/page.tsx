import type { Metadata } from "next";
import { Connexion } from "@/components/connexion/connexion";

export const metadata: Metadata = { title: "Connexion · Central Finance" };

export default function Page() {
  return <Connexion />;
}
