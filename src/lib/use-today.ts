"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** La date du jour (AAAA-MM-JJ) côté navigateur ; chaîne vide pendant le rendu serveur. */
export function useToday(): string {
  return useSyncExternalStore(subscribe, today, () => "");
}
