import { hasRole, ROLES, type Role } from '@shared/index';
import type { Context, MiddlewareHandler } from 'hono';
import {
  clearSessionCookie,
  readSessionCookie,
  resolveAndRollSession,
  setSessionCookie,
} from '../services/session';
import type { AuthenticatedUser, WorkerAppEnv } from '../types';

export const CSRF_HEADER_NAME = 'X-Requested-With' as const;
export const CSRF_HEADER_VALUE = '3doctor-spa' as const;
export const SYNC_RUNNER_EMAIL = 'sync-runner@offline.invalid' as const;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface RequireAuthOptions {
  /**
   * Permits `Authorization: Bearer <SYNC_RUNNER_TOKEN>` authentication.
   * Strictly enforced ONLY when the request path starts with `/api/sync/`.
   */
  allowSyncRunner?: boolean;
  /** Injectable clock (epoch ms) for deterministic tests. */
  now?: () => number;
}

/**
 * Validates same-origin `Origin`/`Referer` + `X-Requested-With: 3doctor-spa` headers
 * on state-changing cookie requests (fail-closed).
 */
export function hasValidCsrfHeaders(c: Context<WorkerAppEnv>): boolean {
  if (c.req.header(CSRF_HEADER_NAME) !== CSRF_HEADER_VALUE) {
    return false;
  }

  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(c.req.url).origin;
  } catch {
    return false;
  }

  if (!expectedOrigin || expectedOrigin === 'null') {
    return false;
  }

  const origin = c.req.header('Origin');
  if (origin !== undefined) {
    return origin !== 'null' && origin === expectedOrigin;
  }

  const referer = c.req.header('Referer');
  if (referer !== undefined) {
    try {
      const refererOrigin = new URL(referer).origin;
      return refererOrigin !== 'null' && refererOrigin === expectedOrigin;
    } catch {
      return false;
    }
  }

  return false;
}

function csrfRejected(c: Context<WorkerAppEnv>) {
  return c.json(
    {
      error: {
        code: 'CSRF_REJECTED',
        message: 'Cross-site request forgery check failed',
      },
    },
    403,
  );
}

/**
 * Middleware enforcing Origin/Referer + `X-Requested-With: 3doctor-spa` CSRF protection
 * on all state-changing HTTP methods (`POST`, `PUT`, `PATCH`, `DELETE`).
 */
export function requireCsrf(): MiddlewareHandler<WorkerAppEnv> {
  return async (c, next) => {
    if (!SAFE_METHODS.has(c.req.method.toUpperCase()) && !hasValidCsrfHeaders(c)) {
      return csrfRejected(c);
    }
    await next();
  };
}

/**
 * Timing-safe `Authorization: Bearer <SYNC_RUNNER_TOKEN>` verification using
 * `crypto.subtle.timingSafeEqual` over SHA-256 digests (fixed 32-byte comparison,
 * preventing length-mismatch throws and timing side-channels).
 */
export async function verifySyncRunnerToken(
  authorizationHeader: string | undefined,
  expectedToken: string | undefined,
): Promise<boolean> {
  if (!authorizationHeader || !expectedToken) return false;
  const trimmedExpected = expectedToken.trim();
  if (!trimmedExpected) return false;

  const match = authorizationHeader.match(/^Bearer\s+(\S+)$/i);
  const providedToken = match?.[1];
  if (!providedToken) return false;

  const encoder = new TextEncoder();
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(providedToken)),
    crypto.subtle.digest('SHA-256', encoder.encode(trimmedExpected)),
  ]);

  return crypto.subtle.timingSafeEqual(providedDigest, expectedDigest);
}

function isSyncRoutePath(path: string): boolean {
  return path.startsWith('/api/sync/');
}

/**
 * Authentication + RBAC middleware for Worker `/api/*` routes:
 * - On `/api/sync/*` with `allowSyncRunner: true`: accepts timing-safe
 *   `Authorization: Bearer <SYNC_RUNNER_TOKEN>` without cookies or CSRF headers
 *   (fails closed if an invalid Authorization header is presented).
 * - Otherwise requires a valid `HttpOnly` session cookie joined live against
 *   `users.active = 1` (instant revocation) plus CSRF validation on state-changing methods.
 * - Enforces `hasRole(user, minRole)` fail-closed RBAC hierarchy.
 */
export function requireAuth(
  minRole: Role,
  options: RequireAuthOptions = {},
): MiddlewareHandler<WorkerAppEnv> {
  return async (c, next) => {
    const authHeader = c.req.header('Authorization');
    const allowRunnerHere = Boolean(options.allowSyncRunner) && isSyncRoutePath(c.req.path);

    if (authHeader !== undefined) {
      if (!allowRunnerHere) {
        return c.json(
          {
            error: {
              code: 'UNAUTHORIZED',
              message: 'Bearer authentication is only permitted on /api/sync/* routes',
            },
          },
          401,
        );
      }

      const validRunner = await verifySyncRunnerToken(authHeader, c.env.SYNC_RUNNER_TOKEN);
      if (!validRunner) {
        return c.json(
          {
            error: {
              code: 'UNAUTHORIZED',
              message: 'Invalid sync runner token',
            },
          },
          401,
        );
      }

      const runnerUser: AuthenticatedUser = {
        email: SYNC_RUNNER_EMAIL,
        role: ROLES.SUPER_ADMIN,
        tambon: '',
        unitCode: '',
        scope: [],
        authMethod: 'sync_runner',
      };

      if (!hasRole(runnerUser, minRole)) {
        return c.json(
          {
            error: {
              code: 'FORBIDDEN',
              message: 'Insufficient permissions',
            },
          },
          403,
        );
      }

      c.set('authUser', runnerUser);
      await next();
      c.header('Cache-Control', 'no-store');
      return;
    }

    // Cookie-authenticated state-changing routes must pass CSRF verification
    if (!SAFE_METHODS.has(c.req.method.toUpperCase()) && !hasValidCsrfHeaders(c)) {
      return csrfRejected(c);
    }

    const rawToken = readSessionCookie(c);
    if (!rawToken) {
      return c.json(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required',
          },
        },
        401,
      );
    }

    const nowMs = options.now ? options.now() : Date.now();
    const user = await resolveAndRollSession(c.env.DB, rawToken, nowMs);
    if (!user) {
      clearSessionCookie(c);
      return c.json(
        {
          error: {
            code: 'UNAUTHORIZED',
            message: 'Session expired or revoked',
          },
        },
        401,
      );
    }

    setSessionCookie(c, rawToken);

    if (!hasRole(user, minRole)) {
      c.header('Cache-Control', 'no-store');
      return c.json(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'Insufficient permissions',
          },
        },
        403,
      );
    }

    c.set('authUser', user);
    await next();
    c.header('Cache-Control', 'no-store');
  };
}

/**
 * Retrieves the authenticated user populated by `requireAuth()`.
 * Throws if invoked outside a `requireAuth()`-protected route.
 */
export function getAuthUser(c: Context<WorkerAppEnv>): AuthenticatedUser {
  const user = c.get('authUser');
  if (!user) {
    throw new Error('getAuthUser called without requireAuth middleware');
  }
  return user;
}
