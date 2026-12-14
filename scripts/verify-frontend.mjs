#!/usr/bin/env node
/**
 * Cross-platform Offline Frontend Verification Runner (`npm run verify:frontend`).
 *
 * Runs strictly offline against pre-installed `frontend/node_modules`:
 *   1. Oxlint (`npm run lint`)
 *   2. TypeScript typecheck (`npx tsc -b --noEmit`)
 *   3. Vitest unit suite (`npm run test`)
 *   4. Vite production build (`npm run build`) with `VITE_API_URL=https://offline.invalid/exec`
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
const BIN_DIR = path.join(FRONTEND_DIR, 'node_modules', '.bin');

function resolveLocalBin(name) {
  const suffix = process.platform === 'win32' ? '.cmd' : '';
  const binPath = path.join(BIN_DIR, name + suffix);
  if (!fs.existsSync(binPath)) {
    throw new Error(
      `Missing local frontend binary "${binPath}". Run dependency installation first: npm --prefix frontend ci`,
    );
  }
  return binPath;
}

function runStep(label, binName, args, extraEnv = {}) {
  console.log(`▶ Frontend: ${label}`);
  const binPath = resolveLocalBin(binName);
  const env = {
    ...process.env,
    ...extraEnv,
  };

  let result;
  if (process.platform === 'win32') {
    const quoteArg = (a) => `"${String(a).replace(/"/g, '\\"')}"`;
    const cmdLine = [quoteArg(binPath), ...args.map(quoteArg)].join(' ');
    result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${cmdLine}"`], {
      cwd: FRONTEND_DIR,
      stdio: 'inherit',
      env,
      windowsVerbatimArguments: true,
    });
  } else {
    result = spawnSync(binPath, args, {
      cwd: FRONTEND_DIR,
      stdio: 'inherit',
      env,
    });
  }

  if (result.error) {
    throw new Error(`Failed to execute ${binName}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

try {
  runStep('lint (oxlint)', 'oxlint', []);
  runStep('typecheck (tsc -b --noEmit)', 'tsc', ['-b', '--noEmit']);
  runStep('unit tests (vitest run)', 'vitest', ['run']);
  runStep('production bundle (vite build, offline VITE_API_URL)', 'vite', ['build'], {
    VITE_API_URL: 'https://offline.invalid/exec',
  });
  console.log('✅ Frontend offline verification passed (lint + typecheck + tests + build)');
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}
