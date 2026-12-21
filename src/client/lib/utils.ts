import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * cn — Tailwind class merge helper (shadcn convention).
 * Combines clsx (conditional classes) + tailwind-merge (dedupe conflicting).
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * formatPercent — display percentage without misleading rounding.
 *
 * 99.6 → "99.6%"
 * 100  → "100%" (not "100.0%")
 * 50   → "50%"
 * 0    → "0%"
 *
 * Never rounds UP — 99.9% stays 99.9%, not 100%.
 */
export function formatPercent(value: number): string {
  return value % 1 === 0 ? `${value}%` : `${value.toFixed(1)}%`;
}
