import type { Context } from 'hono';
import { parseVillageFilterKey } from '../repositories/dashboard';
import type { WorkerAppEnv, WorkerBindings } from '../types';

export function badRequest(c: Context<WorkerAppEnv>, message: string) {
  return c.json(
    {
      error: {
        code: 'BAD_REQUEST',
        message,
      },
    },
    400,
  );
}

export function parsePageQuery(
  raw: string | undefined,
): { ok: true; value: number } | { ok: false; message: string } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: 1 };
  }
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return { ok: false, message: 'page must be a positive integer' };
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return { ok: false, message: 'page must be a positive integer' };
  }
  return { ok: true, value: parsed };
}

export function parseVillageQuery(
  raw: string | undefined,
): { ok: true; value: string } | { ok: false; message: string } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: '' };
  }
  const trimmed = raw.trim();
  if (trimmed.length > 100) {
    return { ok: false, message: 'village filter must be at most 100 characters' };
  }
  const parsed = parseVillageFilterKey(trimmed);
  if (!parsed) {
    return { ok: false, message: 'village filter must have format "<tambon>|<1..99>"' };
  }
  return { ok: true, value: `${parsed.tambon}|${parsed.villageNo}` };
}

export function parseChoiceQuery<T extends string>(
  raw: string | undefined,
  name: string,
  choices: readonly T[],
): { ok: true; value: T | null } | { ok: false; message: string } {
  if (raw === undefined || raw === '') return { ok: true, value: null };
  const value = choices.find((choice) => choice === raw);
  return value
    ? { ok: true, value }
    : { ok: false, message: `${name} must be one of: ${choices.join(', ')}` };
}

export function resolveSigningSecret(env: WorkerBindings): string | null {
  const secret =
    env.PERSONAL_PII_KEY?.trim() ||
    env.OAUTH_CLIENT_SECRET?.trim() ||
    env.SYNC_RUNNER_TOKEN?.trim() ||
    '';
  return secret.length > 0 ? secret : null;
}

export function missingSigningSecret(c: Context<WorkerAppEnv>) {
  return c.json(
    {
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Server signing secret is not configured',
      },
    },
    503,
  );
}
