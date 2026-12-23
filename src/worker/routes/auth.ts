import { zValidator } from '@hono/zod-validator';
import {
  authExchangeRequestSchema,
  computeUserScope,
  hasRole,
  ROLES,
  type Role,
} from '@shared/index';
import { Hono } from 'hono';
import { requireCsrf } from '../middleware/auth';
import { appendAudit } from '../services/audit';
import {
  consumeOAuthState,
  exchangeCodeForGoogleTokens,
  fetchGoogleUserEmail,
  startGoogleOAuth,
} from '../services/google-oauth';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  readSessionCookie,
  resolveAndRollSession,
  setSessionCookie,
} from '../services/session';
import { lookupActiveUnitNames } from '../services/unit-resolution';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';

interface UserRecordRow {
  email: string;
  tambon: string;
  unit_code: string;
  role: Role;
  active: number;
}

function resolveRedirectUri(requestUrl: string, override?: string): string {
  const trimmed = override?.trim();
  if (trimmed) return trimmed;
  return `${new URL(requestUrl).origin}/auth/callback`;
}

function formatAuditScope(user: Pick<UserRecordRow, 'role' | 'tambon'>): string {
  if (hasRole(user, ROLES.ADMIN)) return 'ALL';
  return computeUserScope(user).join(',');
}

export function createAuthRoutes(options: WorkerAppOptions = {}) {
  const getNowMs = () => (options.now ? options.now() : Date.now());

  return new Hono<WorkerAppEnv>()
    .use('*', async (c, next) => {
      await next();
      c.header('Cache-Control', 'no-store');
    })
    .post('/start', requireCsrf(), async (c) => {
      const clientId = c.env.OAUTH_CLIENT_ID?.trim();
      const clientSecret = c.env.OAUTH_CLIENT_SECRET?.trim();
      if (!clientId || !clientSecret) {
        return c.json(
          {
            error: {
              code: 'OAUTH_NOT_CONFIGURED',
              message: 'Google OAuth client is not configured',
            },
          },
          503,
        );
      }

      const redirectUri = resolveRedirectUri(c.req.url, c.env.OAUTH_REDIRECT_URI);
      const started = await startGoogleOAuth(c.env.DB, {
        clientId,
        redirectUri,
        nowMs: getNowMs(),
      });

      return c.json(started, 200);
    })
    .post(
      '/exchange',
      requireCsrf(),
      zValidator('json', authExchangeRequestSchema, (result, c) => {
        if (!result.success) {
          return c.json(
            {
              error: {
                code: 'BAD_REQUEST',
                message: 'Valid authorization code and state are required',
              },
            },
            400,
          );
        }
      }),
      async (c) => {
        const { code, state } = c.req.valid('json');

        const clientId = c.env.OAUTH_CLIENT_ID?.trim();
        const clientSecret = c.env.OAUTH_CLIENT_SECRET?.trim();
        if (!clientId || !clientSecret) {
          return c.json(
            {
              error: {
                code: 'OAUTH_NOT_CONFIGURED',
                message: 'Google OAuth client is not configured',
              },
            },
            503,
          );
        }

        const nowMs = getNowMs();
        const codeVerifier = await consumeOAuthState(c.env.DB, state, nowMs);
        if (!codeVerifier) {
          return c.json(
            {
              authorized: false,
              error: 'invalid or expired state',
            },
            400,
          );
        }

        const redirectUri = resolveRedirectUri(c.req.url, c.env.OAUTH_REDIRECT_URI);
        const tokens = await exchangeCodeForGoogleTokens({
          code,
          codeVerifier,
          clientId,
          clientSecret,
          redirectUri,
          fetchFn: options.fetchFn,
        });

        if (!tokens.ok) {
          return c.json(
            {
              authorized: false,
              error: tokens.error,
            },
            401,
          );
        }

        const email = await fetchGoogleUserEmail(tokens.accessToken, options.fetchFn);
        if (!email) {
          return c.json(
            {
              authorized: false,
              error: 'no verified email in userinfo',
            },
            401,
          );
        }

        const user = await c.env.DB.prepare(
          'SELECT email, tambon, unit_code, role, active FROM users WHERE email = ?',
        )
          .bind(email)
          .first<UserRecordRow>();

        if (!user) {
          await appendAudit(c.env.DB, {
            email,
            scope: '',
            action: 'LOGIN_DENIED',
            details: 'email not in users table',
            now: new Date(nowMs),
          });
          return c.json(
            {
              authorized: false,
              error: 'user not authorized',
            },
            403,
          );
        }

        if (user.active !== 1) {
          await appendAudit(c.env.DB, {
            email: user.email,
            scope: formatAuditScope(user),
            action: 'LOGIN_DENIED',
            details: 'inactive',
            now: new Date(nowMs),
          });
          return c.json(
            {
              authorized: false,
              error: 'user inactive',
            },
            403,
          );
        }

        // Invalidate any prior session cookie carried into re-authentication / account switch
        const previousToken = readSessionCookie(c);
        if (previousToken) {
          await deleteSession(c.env.DB, previousToken);
        }

        const session = await createSession(c.env.DB, user.email, nowMs);
        setSessionCookie(c, session.rawToken);

        await appendAudit(c.env.DB, {
          email: user.email,
          scope: formatAuditScope(user),
          action: 'LOGIN_SUCCESS',
          details: `role=${user.role}`,
          now: new Date(nowMs),
        });

        const unitNames = hasRole(user, ROLES.ADMIN)
          ? []
          : await lookupActiveUnitNames(c.env.DB, user.unit_code);

        return c.json(
          {
            authorized: true,
            email: user.email,
            role: user.role,
            tambon: user.tambon,
            unitCode: user.unit_code ?? '',
            unitNames,
          },
          200,
        );
      },
    )
    .get('/me', async (c) => {
      const rawToken = readSessionCookie(c);
      if (!rawToken) {
        return c.json(
          {
            authorized: false,
            error: 'unauthorized',
          },
          401,
        );
      }

      const user = await resolveAndRollSession(c.env.DB, rawToken, getNowMs());
      if (!user) {
        clearSessionCookie(c);
        return c.json(
          {
            authorized: false,
            error: 'unauthorized',
          },
          401,
        );
      }

      setSessionCookie(c, rawToken);

      const unitNames = hasRole(user, ROLES.ADMIN)
        ? []
        : await lookupActiveUnitNames(c.env.DB, user.unitCode);

      return c.json(
        {
          authorized: true,
          email: user.email,
          role: user.role,
          tambon: user.tambon,
          unitCode: user.unitCode,
          unitNames,
        },
        200,
      );
    })
    .post('/logout', requireCsrf(), async (c) => {
      const rawToken = readSessionCookie(c);
      if (rawToken) {
        await deleteSession(c.env.DB, rawToken);
      }
      clearSessionCookie(c);
      return c.json({ ok: true as const }, 200);
    });
}
