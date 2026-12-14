import assert from 'node:assert/strict';
import test from 'node:test';
import { createGasRuntime } from './harness.mjs';

test('Seam A: runAllTests() passes 100% offline with all 17 registered pure tests', () => {
  const { ctx, violations } = createGasRuntime();
  const result = ctx.runAllTests();

  assert.equal(result.failed, 0);
  assert.equal(result.passed, 17);
  assert.equal(result.total, 17);
  assert.deepEqual(Array.from(result.failures), []);
  assert.deepEqual(violations, [], 'zero Seam D violations during runAllTests');
});

test('Seam A: coverageReport() reports 100% pure function test coverage', () => {
  const { ctx, logs, violations } = createGasRuntime();
  ctx.coverageReport();

  const joined = logs.log.map((args) => args.join(' ')).join('\n');
  assert.match(joined, /Pure functions:\s+17/);
  assert.match(joined, /Pure tests:\s+17/);
  assert.match(joined, /Coverage ratio:\s+100%/);
  assert.doesNotMatch(joined, /✗/, 'no uncovered pure function should appear');
  assert.deepEqual(violations, []);
});

test('Seam A: hashScope() and parseBool() behave deterministically offline', () => {
  const { ctx, violations } = createGasRuntime();

  assert.equal(ctx.hashScope([]), 'all');
  assert.equal(ctx.hashScope(null), 'all');
  const h1 = ctx.hashScope(['ตำบล-ข', 'ตำบล-ก']);
  const h2 = ctx.hashScope(['ตำบล-ก', 'ตำบล-ข']);
  assert.equal(h1, h2, 'hashScope must be order-independent');
  assert.match(h1, /^[0-9a-f]{8}$/, 'hashScope returns 8-char lowercase hex');

  assert.equal(ctx.parseBool(true, false), true);
  assert.equal(ctx.parseBool('TRUE', false), true);
  assert.equal(ctx.parseBool('false', true), false);
  assert.equal(ctx.parseBool('0', true), false);
  assert.equal(ctx.parseBool('', true), true);
  assert.equal(ctx.parseBool(undefined, false), false);
  assert.deepEqual(violations, []);
});
