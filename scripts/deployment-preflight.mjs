import fs from 'node:fs';
import path from 'node:path';

const targetEnv = process.argv[2];
if (targetEnv !== 'staging' && targetEnv !== 'production') {
  console.error('Usage: node scripts/deployment-preflight.mjs <staging|production>');
  process.exit(1);
}

const wranglerPath = path.resolve(process.cwd(), 'wrangler.jsonc');
const raw = fs.readFileSync(wranglerPath, 'utf8');
// Strip single-line comments and trailing commas for JSONC parsing.
const cleaned = raw.replace(/^\s*\/\/.*$/gm, '').replace(/,\s*([}\]])/g, '$1');

const config = JSON.parse(cleaned);
const envConfig = config?.env?.[targetEnv];

if (!envConfig) {
  console.error(`Deployment Preflight failed: missing env.${targetEnv} in wrangler.jsonc`);
  process.exit(1);
}

const errors = [];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DUMMY_UUID = '00000000-0000-0000-0000-000000000000';

if (envConfig.vars?.APP_ENV !== targetEnv) {
  errors.push(`env.${targetEnv}.vars.APP_ENV must equal "${targetEnv}".`);
}

const d1List = envConfig.d1_databases ?? [];

if (d1List.length === 0) {
  errors.push(`env.${targetEnv}.d1_databases must declare at least one D1 binding.`);
} else if (!d1List.some((db) => db.binding === 'DB')) {
  errors.push(`env.${targetEnv}.d1_databases must declare the canonical "DB" binding.`);
}

for (const db of d1List) {
  const name = String(db.database_name ?? '');
  const id = String(db.database_id ?? '');

  if (!name || name.includes('REPLACE_WITH_') || name.includes('YOUR_')) {
    errors.push(
      `env.${targetEnv}.d1_databases[${db.binding}].database_name still contains a placeholder.`,
    );
  }
  if (!id || id.includes('REPLACE_WITH_') || id === DUMMY_UUID || !UUID_RE.test(id)) {
    errors.push(
      `env.${targetEnv}.d1_databases[${db.binding}].database_id is not bound to a real D1 database.`,
    );
  }
  if (db.migrations_dir !== 'migrations') {
    errors.push(
      `env.${targetEnv}.d1_databases[${db.binding}].migrations_dir must be "migrations".`,
    );
  }
}

if (errors.length > 0) {
  console.error(`Deployment Preflight failed for "${targetEnv}":`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  console.error(
    'Bind real D1 database names/IDs in wrangler.jsonc before deploying (see ADR-0007).',
  );
  process.exit(1);
}

console.log(`Deployment Preflight passed for "${targetEnv}".`);
