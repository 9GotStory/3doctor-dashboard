import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { resolveRequestColo } from './lib/colo';
import { createAdminRoutes } from './routes/admin';
import { createAuthRoutes } from './routes/auth';
import { createDashboardRoutes } from './routes/dashboard';
import { createPersonalRoutes } from './routes/personal';
import { createSyncRoutes } from './routes/sync';
import type { WorkerAppEnv, WorkerAppOptions } from './types';

export function createApp(options: WorkerAppOptions = {}) {
  const baseApp = new Hono<WorkerAppEnv>();

  baseApp.use('/api/*', secureHeaders());

  baseApp.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json(
        {
          error: {
            code: err.status === 400 ? 'BAD_REQUEST' : 'HTTP_ERROR',
            message: err.message || 'Request failed',
          },
        },
        err.status,
      );
    }

    return c.json(
      {
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred',
        },
      },
      500,
    );
  });

  const apiRoutes = new Hono<WorkerAppEnv>()
    .get('/health', async (c) => {
      try {
        const row = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
        if (row?.ok !== 1) {
          return c.json(
            {
              error: {
                code: 'DATABASE_UNAVAILABLE',
                message: 'Database health check failed',
              },
            },
            503,
          );
        }

        return c.json({
          ok: true as const,
          env: c.env.APP_ENV,
          database: 'connected' as const,
          colo: resolveRequestColo(c.req.raw, c.env.APP_ENV),
        });
      } catch {
        return c.json(
          {
            error: {
              code: 'DATABASE_UNAVAILABLE',
              message: 'Database health check failed',
            },
          },
          503,
        );
      }
    })
    .route('/auth', createAuthRoutes(options))
    .route('/admin', createAdminRoutes(options))
    .route('/sync', createSyncRoutes(options))
    .route('/personal', createPersonalRoutes(options))
    .route('/', createDashboardRoutes(options));

  const app = baseApp.route('/api', apiRoutes);

  app.notFound((c) => {
    if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
      return c.json(
        {
          error: {
            code: 'NOT_FOUND',
            message: `Route ${c.req.method} ${c.req.path} not found`,
          },
        },
        404,
      );
    }

    return c.text('Not Found', 404);
  });

  return app;
}

const app = createApp();

export type AppType = typeof app;
export { app };
