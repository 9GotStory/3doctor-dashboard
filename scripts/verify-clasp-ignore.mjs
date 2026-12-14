#!/usr/bin/env node
/**
 * Offline `.claspignore` Upload Manifest Verifier (`npm run verify:claspignore`).
 *
 * Reproduces `@google/clasp` local file-filtering behavior (`rootDir: "."`,
 * `.claspignore` gitignore/glob rules, and GAS-supported file types) completely
 * offline — ZERO remote calls, ZERO `clasp push`, and NEVER reads `.clasp.json`.
 *
 * Asserts that the upload manifest equals strictly:
 *   {appsscript.json} ∪ {src/*.gs (13 files)}
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');

export const EXPECTED_MANIFEST = Object.freeze([
  'appsscript.json',
  'src/Auth.gs',
  'src/ClientApi.gs',
  'src/Config.gs',
  'src/Entry.gs',
  'src/Excel.gs',
  'src/Fetch.gs',
  'src/Retry.gs',
  'src/Setup.gs',
  'src/Sheet.gs',
  'src/SyncApi.gs',
  'src/Tests.gs',
  'src/UserAuth.gs',
  'src/Utils.gs',
]);

// Extensions recognized by @google/clasp for Apps Script upload (plus appsscript.json)
const CLASP_UPLOAD_EXTENSIONS = new Set(['.gs', '.js', '.html']);

// Directories pruned during filesystem walk for performance (still verified as ignored in .claspignore)
const WALK_PRUNE_DIRS = new Set(['.git', 'node_modules']);

/**
 * Convert a single `.claspignore` / `.gitignore` glob pattern into a RegExp.
 */
function globPatternToRegex(pattern) {
  let pat = pattern.trim();
  let dirOnly = false;
  if (pat.endsWith('/')) {
    dirOnly = true;
    pat = pat.slice(0, -1);
  }

  let anchored = false;
  if (pat.startsWith('/')) {
    anchored = true;
    pat = pat.slice(1);
  } else if (pat.includes('/')) {
    // Patterns containing a slash (other than trailing) match relative to rootDir
    anchored = !pat.startsWith('**/');
  }

  let regexStr = '';
  let i = 0;
  while (i < pat.length) {
    if (pat.startsWith('**/', i)) {
      regexStr += '(?:.+/)?';
      i += 3;
    } else if (pat.startsWith('/**', i)) {
      regexStr += '(?:/.*)?';
      i += 3;
    } else if (pat.startsWith('**', i)) {
      regexStr += '.*';
      i += 2;
    } else if (pat[i] === '*') {
      regexStr += '[^/]*';
      i += 1;
    } else if (pat[i] === '?') {
      regexStr += '[^/]';
      i += 1;
    } else {
      regexStr += pat[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }

  const prefix = anchored ? '^' : '(?:^|/)';
  const suffix = dirOnly ? '/.*$' : '(?:/.*)?$';
  return new RegExp(prefix + regexStr + suffix);
}

/**
 * Parse `.claspignore` lines into ordered ignore/unignore rules.
 */
export function parseClaspIgnore(content) {
  const rules = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    const pattern = negated ? line.slice(1) : line;
    if (!pattern) continue;
    rules.push({
      raw: line,
      negated,
      regex: globPatternToRegex(pattern),
    });
  }
  return rules;
}

/**
 * Evaluate whether a POSIX relative path is ignored by `.claspignore` rules.
 */
export function isIgnoredByClaspIgnore(relPosixPath, rules) {
  let ignored = false;
  for (const rule of rules) {
    if (rule.regex.test(relPosixPath)) {
      ignored = !rule.negated;
    }
  }
  return ignored;
}

/**
 * Check whether a file path is eligible for `@google/clasp` upload.
 */
export function isClaspUploadableFile(relPosixPath) {
  if (relPosixPath === 'appsscript.json') return true;
  const ext = path.posix.extname(relPosixPath).toLowerCase();
  return CLASP_UPLOAD_EXTENSIONS.has(ext);
}

function walkWorkspace(rootDir, currentDir = rootDir, results = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPosix = path.relative(rootDir, fullPath).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (WALK_PRUNE_DIRS.has(entry.name)) continue;
      walkWorkspace(rootDir, fullPath, results);
    } else if (entry.isFile()) {
      results.push(relPosix);
    }
  }
  return results;
}

export function computeClaspManifest(rootDir = REPO_ROOT) {
  const claspIgnorePath = path.join(rootDir, '.claspignore');
  if (!fs.existsSync(claspIgnorePath)) {
    throw new Error('.claspignore not found at repository root');
  }

  const claspIgnoreText = fs.readFileSync(claspIgnorePath, 'utf8');
  const rules = parseClaspIgnore(claspIgnoreText);

  // Confirm pruned directories and critical non-GAS paths are explicitly ignored in .claspignore
  const mustBeIgnoredSamples = [
    '.git/HEAD',
    'node_modules/pkg/index.js',
    'frontend/src/main.tsx',
    'frontend/dist/index.html',
    '.impeccable/session.json',
    '.impeccable/tmp/notes.js',
    '.clasp.json',
    '.env',
    '.env.local',
    'deploy.sh',
    'deploy.ps1',
    'package.json',
    'scripts/verify-gas-offline.mjs',
    'tests/gas/harness.mjs',
    'AGENTS.md',
    'CLAUDE.md',
    'docs/agent-workflow.md',
    '.github/workflows/ci.yml',
  ];

  const leakedSamples = mustBeIgnoredSamples.filter((sample) => !isIgnoredByClaspIgnore(sample, rules));
  if (leakedSamples.length > 0) {
    throw new Error(`.claspignore failed to exclude required non-GAS paths: ${leakedSamples.join(', ')}`);
  }

  const allFiles = walkWorkspace(rootDir).sort();
  const nonIgnoredFiles = allFiles.filter((file) => !isIgnoredByClaspIgnore(file, rules));
  const uploadManifest = nonIgnoredFiles.filter((file) => isClaspUploadableFile(file));

  return {
    allFilesCount: allFiles.length,
    nonIgnoredFiles,
    uploadManifest,
  };
}

function main() {
  const { nonIgnoredFiles, uploadManifest } = computeClaspManifest(REPO_ROOT);

  console.log('=== Offline .claspignore Upload Manifest ===');
  for (const file of uploadManifest) {
    console.log(`  + ${file}`);
  }

  const expected = [...EXPECTED_MANIFEST].sort();
  const actualUpload = [...uploadManifest].sort();
  const actualNonIgnored = [...nonIgnoredFiles].sort();

  const missing = expected.filter((f) => !actualUpload.includes(f));
  const extraUpload = actualUpload.filter((f) => !expected.includes(f));
  const extraNonIgnored = actualNonIgnored.filter((f) => !expected.includes(f));

  const failures = [];
  if (missing.length > 0) failures.push(`Missing expected GAS files: ${missing.join(', ')}`);
  if (extraUpload.length > 0) failures.push(`Unexpected GAS upload files: ${extraUpload.join(', ')}`);
  if (extraNonIgnored.length > 0) {
    failures.push(`Non-ignored stray files outside expected 14-file manifest: ${extraNonIgnored.join(', ')}`);
  }

  if (failures.length > 0) {
    console.error('❌ Offline .claspignore manifest verification FAILED:');
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }

  console.log(`✅ Offline upload manifest verified (${actualUpload.length} files: appsscript.json + 13 src/*.gs, zero remote calls)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }
}
