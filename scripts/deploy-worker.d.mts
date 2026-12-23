export interface WranglerEnvConfig {
  name?: string;
  vars?: { APP_ENV?: string };
  d1_databases?: Array<{ binding: string; database_name?: string; database_id?: string }>;
}

export function loadExpectedEnvConfig(
  cwd: string,
  targetEnv: 'staging' | 'production',
): WranglerEnvConfig;

export function validateRedirectedWranglerConfig(
  cwd: string,
  targetEnv: 'staging' | 'production',
  expectedEnv: WranglerEnvConfig,
): string[];
