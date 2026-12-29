// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findSchemaFailures } from './lib/schema-check.mjs';

const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'migrations',
);
const MIGRATIONS = fs
  .readdirSync(migrationsDir)
  .sort()
  .map((file) => fs.readFileSync(path.join(migrationsDir, file), 'utf8'));

/** A later migration that rebuilds a table and forgets a part of it. */
const rebuild = (table: string, columns: string) => `
  DROP TABLE ${table};
  CREATE TABLE ${table} (
    budget_year TEXT, sync_run_id TEXT, row_index INTEGER, tambon TEXT, ${columns}
  );`;

describe('the schema check of the governance verifier (#184, ADR-0027)', () => {
  it('passes for the migrations of this repository', () => {
    expect(findSchemaFailures(MIGRATIONS)).toEqual([]);
  });

  it('fails when an elderly table loses the constraint on 13 digits in a row', () => {
    expect(findSchemaFailures(MIGRATIONS.slice(0, 12))).toEqual(
      expect.arrayContaining([
        expect.stringContaining('elderly_wait_records.record_json'),
        expect.stringContaining('elderly_ok_records.record_json'),
        expect.stringContaining('elderly_ok_records.full_name'),
      ]),
    );
    expect(
      findSchemaFailures([...MIGRATIONS, rebuild('elderly_wait_records', 'record_json TEXT')]),
    ).toEqual([
      'elderly_wait_records.tambon must refuse 13 digits in a row (CHECK, ADR-0027)',
      'elderly_wait_records.record_json must refuse 13 digits in a row (CHECK, ADR-0027)',
    ]);
  });

  it('fails when a table that keeps history is gone', () => {
    expect(findSchemaFailures([...MIGRATIONS, 'DROP TABLE volunteer_item_first_done;'])).toEqual([
      'volunteer_item_first_done is missing: a new sync cannot bring its history back',
    ]);
  });

  it('fails when an elderly table refuses the masked form', () => {
    const byHeader = `record_json TEXT CHECK (
      instr(record_json, '"เลขบัตรประชาชน"') = 0 AND instr(record_json, '1111111111111') = 0
    ), CHECK (instr(tambon, '1111111111111') = 0)`;
    expect(findSchemaFailures([...MIGRATIONS, rebuild('elderly_wait_records', byHeader)])).toEqual([
      'elderly_wait_records must take the national ID as the source masks it (ADR-0027)',
    ]);
  });

  it.each(['cid', 'national_id', 'เลขบัตรประชาชน'])(
    'fails for a column of a plaintext national ID named %s',
    (column) => {
      expect(
        findSchemaFailures([...MIGRATIONS, `ALTER TABLE users ADD COLUMN "${column}" TEXT;`]),
      ).toEqual([`users.${column} must not hold a plaintext national ID (ADR-0008, ADR-0027)`]);
    },
  );
});
