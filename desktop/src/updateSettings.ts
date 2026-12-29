import { useSyncExternalStore } from "react";

export type UpdateTarget = "dashboard" | "firmware";

const listeners = new Set<() => void>();
const key = (target: UpdateTarget) => `autoUpdate.${target}`;

/** On by default. */
export const autoUpdate = (target: UpdateTarget) => localStorage.getItem(key(target)) !== "off";

export function setAutoUpdate(target: UpdateTarget, on: boolean) {
  localStorage.setItem(key(target), on ? "on" : "off");
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useAutoUpdate = (target: UpdateTarget) => useSyncExternalStore(subscribe, () => autoUpdate(target));
