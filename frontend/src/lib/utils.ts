import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * cn — Tailwind class merge helper (shadcn convention).
 * Combines clsx (conditional classes) + tailwind-merge (dedupe conflicting).
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
