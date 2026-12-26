import { useEffect, useState } from "react";

export const DATE_FORMATS = ["DD.MM.YYYY", "MM/DD/YYYY", "YYYY-MM-DD", "Fri, 25 Dec"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export type ClockSettings = { hour12: boolean; showDate: boolean; dateFormat: DateFormat };

const DEFAULTS: ClockSettings = { hour12: false, showDate: false, dateFormat: "DD.MM.YYYY" };
const KEY = "clockSettings";

function load(): ClockSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function useClockSettings() {
  const [settings, setSettings] = useState(load);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(settings)), [settings]);
  return [settings, setSettings] as const;
}

const two = (n: number) => String(n).padStart(2, "0");

export function formatDate(now: Date, format: DateFormat) {
  const d = two(now.getDate());
  const m = two(now.getMonth() + 1);
  const y = now.getFullYear();
  if (format === "DD.MM.YYYY") return `${d}.${m}.${y}`;
  if (format === "MM/DD/YYYY") return `${m}/${d}/${y}`;
  if (format === "YYYY-MM-DD") return `${y}-${m}-${d}`;
  const weekday = now.toLocaleDateString("en-GB", { weekday: "short" });
  const month = now.toLocaleDateString("en-US", { month: "short" });
  return `${weekday}, ${now.getDate()} ${month}`;
}

/** The three text parts of the clock screen. Empty strings are not shown. */
export function formatClock(now: Date, { hour12, showDate, dateFormat }: ClockSettings) {
  const hours = now.getHours();
  return {
    time: `${hour12 ? hours % 12 || 12 : two(hours)}:${two(now.getMinutes())}`,
    period: hour12 ? (hours < 12 ? "AM" : "PM") : "",
    date: showDate ? formatDate(now, dateFormat) : "",
  };
}
