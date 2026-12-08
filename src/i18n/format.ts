// Locale-aware formatting through Intl, in the current UI language.
import { formattingLocale } from './index';

export function formatDate(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(formattingLocale(), { dateStyle: 'medium' }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toDateString();
  }
}

/** 0.9 → "90%" (vi: "90%"). */
export function formatPercent(fraction: number): string {
  try {
    return new Intl.NumberFormat(formattingLocale(), { style: 'percent', maximumFractionDigits: 0 }).format(fraction);
  } catch {
    return `${Math.round(fraction * 100)}%`;
  }
}

/** Narration speed multiplier: 0.9 → "0.9×" (vi: "0,9×"). */
export function formatSpeed(multiplier: number): string {
  try {
    return `${new Intl.NumberFormat(formattingLocale(), { maximumFractionDigits: 2 }).format(multiplier)}×`;
  } catch {
    return `${multiplier}×`;
  }
}

/** Storage size: 2_350_000 → "2.4 MB" (vi: "2,4 MB"). */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = Math.max(0, bytes);
  let u = 0;
  while (v >= 1000 && u < units.length - 1) {
    v /= 1000;
    u++;
  }
  const digits = u >= 2 && v < 100 ? 1 : 0;
  try {
    return `${new Intl.NumberFormat(formattingLocale(), { maximumFractionDigits: digits }).format(v)} ${units[u]}`;
  } catch {
    return `${v.toFixed(digits)} ${units[u]}`;
  }
}
