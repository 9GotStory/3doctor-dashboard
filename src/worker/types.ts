import type { Role } from '@shared/index';

export interface WorkerBindings extends Cloudflare.Env {
  OAUTH_CLIENT_ID?: string;
  OAUTH_CLIENT_SECRET?: string;
  OAUTH_REDIRECT_URI?: string;
  SYNC_RUNNER_TOKEN?: string;
  LOGIN_PID?: string;
  LOGIN_PASSWORD?: string;
  PERSONAL_PII_KEY?: string;
}

export type AuthMethod = 'session' | 'sync_runner';

export interface AuthenticatedUser {
  email: string;
  role: Role;
  tambon: string;
  unitCode: string;
  scope: string[];
  authMethod: AuthMethod;
}

export interface WorkerVariables {
  authUser?: AuthenticatedUser;
}

export interface WorkerAppEnv {
  Bindings: WorkerBindings;
  Variables: WorkerVariables;
}

export interface WorkerAppOptions {
  /** Injectable fetch implementation for offline OAuth / upstream unit & integration tests. */
  fetchFn?: typeof fetch;
  /** Injectable wall-clock provider (epoch ms) for deterministic TTL & rolling session tests. */
  now?: () => number;
}
