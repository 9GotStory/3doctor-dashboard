/**
 * Node 26 native TypeScript loader bridge for CLI scripts in `scripts/`.
 *
 * Registers an idempotent `node:module` `registerHooks` resolver so extensionless
 * relative `.ts` imports inside `src/shared/` resolve cleanly under plain `node`
 * without any build step or third-party bundler.
 */

import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let hooksRegistered = false;

export function ensureSharedTsHooks() {
  if (hooksRegistered) return;
  hooksRegistered = true;

  if (typeof registerHooks !== 'function') return;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context);
      } catch (err) {
        if (context.parentURL && specifier.startsWith('.')) {
          const parentDir = path.dirname(fileURLToPath(context.parentURL));
          const base = path.resolve(parentDir, specifier);
          for (const candidate of [`${base}.ts`, path.join(base, 'index.ts')]) {
            if (fs.existsSync(candidate)) {
              return nextResolve(pathToFileURL(candidate).href, context);
            }
          }
        }
        throw err;
      }
    },
  });
}

let cachedShared = null;

/**
 * Loads the canonical isomorphic shared modules (`excel-parser`, `budget-year`,
 * `pdpa`, `auth`) for Node CLI scripts.
 */
export async function loadSharedModules() {
  if (cachedShared) return cachedShared;
  ensureSharedTsHooks();

  const [excelParser, budgetYear, pdpa, auth] = await Promise.all([
    import('../../src/shared/excel-parser.ts'),
    import('../../src/shared/budget-year.ts'),
    import('../../src/shared/pdpa.ts'),
    import('../../src/shared/auth.ts'),
  ]);

  cachedShared = {
    ...excelParser,
    ...budgetYear,
    ...pdpa,
    ...auth,
  };
  return cachedShared;
}
