#!/usr/bin/env node
/**
 * Offline GAS Verification Runner (`npm run verify:gas`).
 *
 * 1. Validates all 13 `src/*.gs` files for exact file set, valid UTF-8,
 *    zero UTF-8 BOM, zero Mojibake, and valid JS syntax via `vm.Script`.
 * 2. Executes all Node VM GAS seam tests (`tests/gas/*.test.mjs`) using
 *    100% synthetic fixtures and fail-fast Seam D stubs (zero network calls).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { GAS_SOURCE_FILES, GAS_SRC_DIR, REPO_ROOT } from '../tests/gas/harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GAS_TEST_DIR = path.join(REPO_ROOT, 'tests', 'gas');

// Windows-874 / Latin-1 double-encoded UTF-8 Mojibake signatures
// Avoids false positives on valid Thai words (e.g., เธอ, เนื่องจาก, เนื้อหา)
const MOJIBAKE_PATTERNS = [
  /เธ[\u0E01-\u0E3A]เธ[\u0E01-\u0E3A]/,
  /เน[\u0080-\u009F\u20AC\u2026\u2018-\u201E\u2022\u02C6\u2030\u0152\u0153\u0160\u0161\u0178]/,
  /โ€”/,
  /โ†’/,
  /โœ/,
  /โ Œ/,
  /โ”€/,
  /ยง\d/,
];

function verifyGasStaticIntegrity() {
  const actualFiles = fs
    .readdirSync(GAS_SRC_DIR)
    .filter((f) => f.endsWith('.gs'))
    .sort();
  const expectedFiles = [...GAS_SOURCE_FILES].sort();

  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
    throw new Error(
      `GAS source file mismatch.\nExpected (${expectedFiles.length}): ${expectedFiles.join(', ')}\nActual (${actualFiles.length}): ${actualFiles.join(', ')}`,
    );
  }

  const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
  const errors = [];

  for (const file of expectedFiles) {
    const filePath = path.join(GAS_SRC_DIR, file);
    const rawBytes = fs.readFileSync(filePath);

    // 1. Zero UTF-8 BOM
    if (rawBytes.length >= 3 && rawBytes[0] === 0xef && rawBytes[1] === 0xbb && rawBytes[2] === 0xbf) {
      errors.push(`src/${file}: contains UTF-8 BOM (EF BB BF)`);
    }

    // 2. Valid UTF-8
    let text;
    try {
      text = utf8Decoder.decode(rawBytes);
    } catch (e) {
      errors.push(`src/${file}: invalid UTF-8 (${e.message})`);
      continue;
    }

    // 3. Zero U+FFFD replacement chars
    if (text.includes('\uFFFD')) {
      errors.push(`src/${file}: contains Unicode replacement character U+FFFD`);
    }

    // 4. Zero Mojibake patterns
    for (const pattern of MOJIBAKE_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        errors.push(`src/${file}: detected Mojibake sequence "${match[0]}"`);
        break;
      }
    }

    // 5. Valid JS syntax (V8 parse check)
    try {
      new vm.Script(text, { filename: `src/${file}` });
    } catch (e) {
      errors.push(`src/${file}: JS syntax error (${e.message})`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`GAS static checks failed:\n  - ${errors.join('\n  - ')}`);
  }

  console.log(`✅ GAS static integrity passed (${expectedFiles.length} files: clean UTF-8, zero BOM, zero Mojibake, valid JS syntax)`);
}

function runGasSeamTests() {
  const testFiles = fs
    .readdirSync(GAS_TEST_DIR)
    .filter((f) => f.endsWith('.test.mjs'))
    .sort()
    .map((f) => path.join(GAS_TEST_DIR, f));

  if (testFiles.length === 0) {
    throw new Error(`No GAS test files found in ${GAS_TEST_DIR}`);
  }

  console.log(`▶ Running ${testFiles.length} offline GAS seam test suites...`);
  const result = spawnSync(process.execPath, ['--test', ...testFiles], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

try {
  verifyGasStaticIntegrity();
  runGasSeamTests();
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}
