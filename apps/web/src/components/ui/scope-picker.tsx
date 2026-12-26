"use client";

import { useStore } from "@/lib/store";
import { Segmented } from "./segmented";

/** Choix du périmètre : visible pour l'admin seulement, un membre ne voit que lui-même. */
export function ScopePicker() {
  const { data, isAdmin, scope, setScope } = useStore();
  if (!isAdmin) return null;
  const options = [{ value: "foyer", label: "Foyer" }, ...data.members.map((m) => ({ value: m.id, label: m.name }))];
  return <Segmented label="Périmètre" options={options} value={scope ?? "foyer"} onChange={(v) => setScope(v === "foyer" ? null : v)} />;
}
