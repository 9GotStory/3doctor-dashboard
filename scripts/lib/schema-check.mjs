/**
 * National ID rules of the D1 schema (ADR-0008, ADR-0027), checked on the schema that the
 * migrations end up with: they run in an in-memory SQLite database, without D1 or the network.
 */

import { DatabaseSync } from 'node:sqlite';

const ELDERLY_TABLES = ['elderly_wait_records', 'elderly_ok_records'];
/** Columns of an elderly table that come from this system and not from a cell of the source. */
const OWN_COLUMNS = new Set(['budget_year', 'sync_run_id', 'row_index', 'unit_code']);
/** `personal_records` holds ciphertext, a masked form and a blind index under other names. */
const PLAINTEXT_ID_COLUMN = /^(?:เลขบัตรประชาชน|national_id|id_card|cid|citizen_cid|doctor1_cid)$/i;

const FULL_ID = '1111111111111';
const MASKED_RECORD = '{"เลขบัตรประชาชน":"11111111XXXXX"}';

export function findSchemaFailures(migrations) {
  const db = new DatabaseSync(':memory:');
  try {
    for (const sql of migrations) db.exec(sql);

    const failures = [];
    const columnsOf = (table) =>
      db
        .prepare('SELECT name FROM pragma_table_info(?)')
        .all(table)
        .map(({ name }) => name);

    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    for (const { name: table } of tables) {
      for (const column of columnsOf(table)) {
        if (PLAINTEXT_ID_COLUMN.test(column)) {
          failures.push(
            `${table}.${column} must not hold a plaintext national ID (ADR-0008, ADR-0027)`,
          );
        }
      }
    }

    db.exec(
      "INSERT INTO sync_runs (run_id, budget_year, module_key, status) VALUES ('check', '2570', 'ELDERLY_OK', 'staged')",
    );
    let rowIndex = 0;
    const accepts = (table, values) => {
      const row = { record_json: '{}', ...values };
      const names = Object.keys(row);
      try {
        db.prepare(
          `INSERT INTO ${table} (budget_year, sync_run_id, row_index, ${names.join(', ')})
           VALUES ('2570', 'check', ${rowIndex++}, ${names.map(() => '?').join(', ')})`,
        ).run(...Object.values(row));
        return true;
      } catch (err) {
        if (/CHECK constraint failed/.test(err.message)) return false;
        throw err;
      }
    };
    for (const table of ELDERLY_TABLES) {
      for (const column of columnsOf(table).filter((name) => !OWN_COLUMNS.has(name))) {
        if (accepts(table, { [column]: FULL_ID })) {
          failures.push(`${table}.${column} must refuse 13 digits in a row (CHECK, ADR-0027)`);
        }
      }
      if (!accepts(table, { record_json: MASKED_RECORD })) {
        failures.push(`${table} must take the national ID as the source masks it (ADR-0027)`);
      }
    }
    return failures;
  } finally {
    db.close();
  }
}
