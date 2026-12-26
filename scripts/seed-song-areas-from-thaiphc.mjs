#!/usr/bin/env node
/**
 * On-demand import of the Song District (5406) areas from `thaiphc-portal-db-prod` (ADR-0009).
 * thaiphc owns this data, so the import always follows it (ADR-0023, #126).
 *
 * Reads ONLY non-PII geographic/facility lookup tables (`lookup_subdistricts`,
 * `lookup_health_services`, `lookup_villages`) and the non-PII aggregate
 * `(subdistrict_id, village_no, health_service_id)` mapping from `thaiphc-portal-db-prod`.
 * Zero volunteer/citizen PII (names, CIDs, phones, bank accounts) is ever read.
 *
 * Usage:
 *   # Dry-run: list what would change and write the SQL, without mutating target D1
 *   node scripts/seed-song-areas-from-thaiphc.mjs --env staging --remote --out /tmp/seed-areas.sql
 *
 *   # Apply that SQL to target D1. Refused when anything has changed since the dry run
 *   node scripts/seed-song-areas-from-thaiphc.mjs --env staging --remote --out /tmp/seed-areas.sql --apply
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE_DB = 'thaiphc-portal-db-prod';

const TARGET_DB_BY_ENV = {
  local: '3doctor-dashboard-db-local',
  staging: '3doctor-dashboard-db-staging',
  production: '3doctor-dashboard-db-production',
};

function parseArgs(argv) {
  const args = {
    env: 'staging',
    remote: false,
    apply: false,
    out: '',
    sourceDb: SOURCE_DB,
  };
  for (let i = 2; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--env' && argv[i + 1]) {
      args.env = argv[++i];
    } else if (flag === '--remote') {
      args.remote = true;
    } else if (flag === '--apply') {
      args.apply = true;
    } else if (flag === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    } else if (flag === '--source-db' && argv[i + 1]) {
      args.sourceDb = argv[++i];
    } else if (flag === '--help' || flag === '-h') {
      console.log(
        'Usage: node scripts/seed-song-areas-from-thaiphc.mjs --env <local|staging|production> [--remote] [--out <path>] [--apply]',
      );
      process.exit(0);
    }
  }
  if (!Object.hasOwn(TARGET_DB_BY_ENV, args.env)) {
    throw new Error(`Invalid --env "${args.env}". Expected local, staging, or production.`);
  }
  return args;
}

function runWranglerD1Json(dbName, sql, { envName, remote }) {
  const cmdArgs = ['exec', 'wrangler', 'd1', 'execute', dbName, '--json'];
  if (envName && envName !== 'local') {
    cmdArgs.push('--env', envName);
  }
  if (remote) {
    cmdArgs.push('--remote');
  }
  cmdArgs.push('--command', sql);

  const stdout = execFileSync('pnpm', cmdArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const parsed = JSON.parse(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error(`Unexpected wrangler JSON output for ${dbName}`);
  }
  return parsed.map((entry) => entry.results ?? []);
}

function sqlString(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return `'${s.replace(/'/g, "''")}'`;
}

function normalizeNumericCode(code) {
  const digits = String(code ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return String(Number.parseInt(digits, 10));
}

function parsePrimaryLocations(healthServices) {
  const primarySet = new Set();
  for (const hs of healthServices) {
    try {
      const areas = JSON.parse(hs.service_areas_json || '[]');
      if (!Array.isArray(areas)) continue;
      for (const area of areas) {
        if (!area?.is_primary || !area.subdistrict_code || !Array.isArray(area.village_nos)) {
          continue;
        }
        // Only mark single-village primary entries (facility location) or first primary village
        if (area.village_nos.length === 1) {
          const vNo = Number.parseInt(String(area.village_nos[0]), 10);
          if (Number.isInteger(vNo)) {
            primarySet.add(`${hs.code}|${area.subdistrict_code}|${vNo}`);
          }
        }
      }
    } catch {
      // Ignore malformed JSON in optional metadata
    }
  }
  return primarySet;
}

/** Rows never belong to the district office (#79). As `SQL_NOT_OFFICE` of the Worker. */
const NOT_OFFICE = "u.service_type != 'สำนักงานสาธารณสุขอำเภอ'";

const NOW = "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')";

/** The unit of a waiting person: that of the village, as `resolveGeneric` of the Worker gives it. */
const WAITING_UNIT = `COALESCE((
  SELECT v.unit_code
  FROM villages v
  INNER JOIN units u ON u.code = v.unit_code AND u.active = 1 AND ${NOT_OFFICE}
  WHERE v.active = 1
    AND v.tambon = elderly_wait_records.tambon
    AND CAST(v.village_no AS TEXT) = ltrim(trim(replace(coalesce(json_extract(elderly_wait_records.record_json, '$."หมู่ที่"'), ''), '''', '')), '0')
  LIMIT 1
), '')`;

/** The tambons of an account, as `computeCoveredTambonsForUnits` of the Worker gives them. */
const ACCOUNT_TAMBONS = `COALESCE((
  SELECT group_concat(tambon, ',') FROM (
    SELECT u.tambon FROM units u
    WHERE u.active = 1 AND u.tambon != ''
      AND instr(',' || replace(users.unit_code, ' ', '') || ',', ',' || u.code || ',') > 0
    UNION
    SELECT v.tambon FROM villages v
    INNER JOIN units u ON u.code = v.unit_code AND u.active = 1
    WHERE v.active = 1 AND v.tambon != ''
      AND instr(',' || replace(users.unit_code, ' ', '') || ',', ',' || u.code || ',') > 0
    ORDER BY 1
  )
), '')`;

/** What the import changes in one stored row, in words. Without a stored row it is new. */
function describeChanges(existing, row) {
  if (!existing) return ['new'];
  return [
    ...('active' in existing && Number(existing.active) !== 1 ? ['switched on'] : []),
    ...Object.entries(row)
      .filter(([column, value]) => String(existing[column] ?? '') !== String(value))
      .map(([column, value]) => `${column} "${existing[column] ?? ''}" -> "${value}"`),
  ];
}

/** Writes a row over the stored one with the same code. `extra` holds SQL, not values. */
function upsertSql(table, row, extra) {
  const values = Object.entries(row).map(([column, value]) => [
    column,
    typeof value === 'number' ? String(value) : sqlString(value),
  ]);
  const all = [...values, ...Object.entries(extra)];
  const updates = all.filter(([column]) => column !== 'code');
  return `INSERT INTO ${table} (${all.map(([column]) => column).join(', ')}) VALUES (${all.map(([, sql]) => sql).join(', ')}) ON CONFLICT(code) DO UPDATE SET ${updates.map(([column]) => `${column} = excluded.${column}`).join(', ')};`;
}

/** Units of thaiphc as rows of `units`, with the unit codes that are already in use. */
function toUnitRows(healthServices, existingUnits) {
  // Preserve existing `units.code` PK values (e.g. '6414' or '06414') when matching legacy_5digit_code
  const existingCodeByNorm = new Map();
  for (const u of existingUnits) {
    const norm = normalizeNumericCode(u.code);
    if (norm) existingCodeByNorm.set(norm, String(u.code));
  }
  const nameByCode = new Map();
  return healthServices.map((hs) => {
    const legacy5 = String(hs.legacy_5digit_code || '').trim();
    const norm = normalizeNumericCode(legacy5 || hs.code);
    const code = existingCodeByNorm.get(norm) || norm || String(hs.code).trim();
    if (nameByCode.has(code)) {
      throw new Error(
        `Two units of thaiphc have the code ${code}: ${nameByCode.get(code)} and ${hs.name_th}.`,
      );
    }
    nameByCode.set(code, hs.name_th);
    return {
      code,
      name: hs.name_th,
      tambon: hs.subdistrict_name_th,
      hospcode9: String(hs.code).trim(),
      legacy_5digit_code: legacy5,
      service_type: hs.health_service_type_name_th || '',
      subdistrict_code: hs.subdistrict_code || '',
    };
  });
}

/** Villages of thaiphc as rows of `villages`. The unit is the one with the most active อสม. there. */
function toVillageRows(villages, villageUnitPairs, healthServices, units) {
  const unitCodeByHospcode9 = new Map(units.map((u) => [u.hospcode9, u.code]));
  // Pairs arrive ordered by (subdistrict_id, village_no, osm_cnt DESC, health_service_id ASC)
  // so the first seen entry is deterministically the primary/majority unit.
  const hospcodeByVillage = new Map();
  for (const pair of villageUnitPairs) {
    const vNo = Number.parseInt(String(pair.village_no), 10);
    if (!pair.subdistrict_id || !Number.isInteger(vNo) || !pair.health_service_id) continue;
    const key = `${String(pair.subdistrict_id).trim()}|${vNo}`;
    if (!hospcodeByVillage.has(key)) {
      hospcodeByVillage.set(key, String(pair.health_service_id).trim());
    }
  }
  const primaryLocations = parsePrimaryLocations(healthServices);
  return villages.flatMap((v) => {
    const vNo = Number.parseInt(String(v.village_no), 10);
    const sdCode = String(v.subdistrict_code || '').trim();
    if (!sdCode || !Number.isInteger(vNo)) return [];
    const hospcode9 = hospcodeByVillage.get(`${sdCode}|${vNo}`) || '';
    return [
      {
        code: String(v.code),
        village_code_8digit: v.village_code_8digit || '',
        subdistrict_code: sdCode,
        tambon: v.subdistrict_name_th,
        village_no: vNo,
        name_th: v.name_th,
        unit_code: unitCodeByHospcode9.get(hospcode9) ?? '',
        is_primary_location: primaryLocations.has(`${hospcode9}|${sdCode}|${vNo}`) ? 1 : 0,
      },
    ];
  });
}

/**
 * Compares thaiphc with the target. thaiphc always wins, also over a stored unit of a village, and
 * what it no longer has goes (ADR-0023). Returns the SQL and a line for every value that changes.
 */
export function planAreaImport({
  subdistricts,
  healthServices,
  villages,
  villageUnitPairs,
  existingSubdistricts,
  existingUnits,
  existingVillages,
}) {
  // An empty answer would switch everything off
  const lists = { subdistricts, healthServices, villages, villageUnitPairs };
  for (const [name, rows] of Object.entries(lists)) {
    if (!rows?.length) throw new Error(`thaiphc returned no ${name}: nothing is imported.`);
  }

  const subdistrictRows = subdistricts.map((sd) => ({
    code: String(sd.code),
    name_th: sd.name_th,
    name_en: sd.name_en || '',
    postal_code: sd.postal_code || '',
  }));
  const units = toUnitRows(healthServices, existingUnits);
  const places = toVillageRows(villages, villageUnitPairs, healthServices, units);
  const unitByCode = new Map(units.map((u) => [u.code, u]));
  const placeByCode = new Map(places.map((v) => [v.code, v]));

  const nameSubdistrict = (sd) => `subdistrict ${sd.code} ${sd.name_th}`;
  const nameUnit = (u) => `unit ${u.code} ${u.name}`;
  const nameVillage = (v) => `village ${v.tambon} หมู่ ${v.village_no} (${v.code})`;

  const changes = [];
  const lines = [];

  // 1. Free the 9-digit codes and village numbers that somebody else has now: both are unique.
  //    A unit stays, switched off, because accounts and stored rows name it.
  for (const u of existingUnits) {
    const next = unitByCode.get(String(u.code));
    if (!next && Number(u.active) === 1) {
      changes.push(`${nameUnit(u)}: no longer in thaiphc, switched off`);
      lines.push(
        `UPDATE units SET active = 0, updated_at = ${NOW} WHERE code = ${sqlString(u.code)};`,
      );
    } else if (next && next.hospcode9 !== u.hospcode9) {
      lines.push(`UPDATE units SET hospcode9 = '' WHERE code = ${sqlString(u.code)};`);
    }
  }
  for (const v of existingVillages) {
    const next = placeByCode.get(String(v.code));
    if (!next) changes.push(`${nameVillage(v)}: no longer in thaiphc, removed`);
    const hasMoved =
      next &&
      (next.village_no !== Number(v.village_no) || next.subdistrict_code !== v.subdistrict_code);
    if (!next || hasMoved) lines.push(`DELETE FROM villages WHERE code = ${sqlString(v.code)};`);
  }

  // 2. Write what thaiphc has
  const write = (table, rows, existing, nameOf, extra) => {
    const existingByCode = new Map(existing.map((row) => [String(row.code), row]));
    for (const row of rows) {
      for (const change of describeChanges(existingByCode.get(row.code), row)) {
        changes.push(`${nameOf(row)}: ${change}`);
      }
      lines.push(upsertSql(table, row, { ...extra, updated_at: NOW }));
    }
  };
  write('subdistricts', subdistrictRows, existingSubdistricts, nameSubdistrict, {});
  write('units', units, existingUnits, nameUnit, { active: '1' });
  write('villages', places, existingVillages, nameVillage, { active: '1' });

  // 3. What is derived from the areas: the unit of the waiting list and the tambons of accounts.
  //    The other datasets take their unit when they are stored (Forced Re-Resolve).
  lines.push(
    `UPDATE elderly_wait_records SET unit_code = ${WAITING_UNIT} WHERE sync_run_id IN (SELECT active_run_id FROM sync_meta WHERE module_key = 'ELDERLY_WAIT' AND active_run_id IS NOT NULL) AND unit_code != ${WAITING_UNIT};`,
    `UPDATE users SET tambon = ${ACCOUNT_TAMBONS}, updated_at = ${NOW} WHERE role IN ('UNIT_ADMIN', 'STAFF') AND unit_code != '' AND tambon != ${ACCOUNT_TAMBONS};`,
  );

  // The list is part of the file, so that an approval covers both
  const header = ['Generated by scripts/seed-song-areas-from-thaiphc.mjs (ADR-0023)', ...changes];
  const comments = header.map((text) => `-- ${text.replace(/\s+/g, ' ')}`);
  return { sql: `${[...comments, ...lines].join('\n')}\n`, changes };
}

/** Whoever approves an import approves a dry run, so exactly that SQL may be applied. */
export function assertReviewed(path, sql) {
  if (!existsSync(path) || readFileSync(path, 'utf8') !== sql) {
    throw new Error(
      `${path} is not what this import would run now. Make a new dry run with the same --out, and have its list approved.`,
    );
  }
}

function main() {
  const args = parseArgs(process.argv);
  const targetDb = TARGET_DB_BY_ENV[args.env];

  console.log(`Reading non-PII area lookups from ${args.sourceDb}...`);
  const [subdistricts, healthServices, villages, villageUnitPairs] = runWranglerD1Json(
    args.sourceDb,
    [
      'SELECT code, name_th, name_en, postal_code FROM lookup_subdistricts ORDER BY code;',
      'SELECT code, legacy_5digit_code, name_th, subdistrict_code, subdistrict_name_th, health_service_type_name_th, service_areas_json FROM lookup_health_services ORDER BY code;',
      'SELECT code, village_code_8digit, subdistrict_code, subdistrict_name_th, village_no, name_th FROM lookup_villages ORDER BY subdistrict_code, CAST(village_no AS INTEGER);',
      "SELECT subdistrict_id, village_no, health_service_id, COUNT(*) AS osm_cnt FROM osm_profiles WHERE presence_status = 'ACTIVE' AND subdistrict_id IS NOT NULL AND village_no IS NOT NULL AND health_service_id IS NOT NULL GROUP BY subdistrict_id, village_no, health_service_id ORDER BY subdistrict_id ASC, CAST(village_no AS INTEGER) ASC, osm_cnt DESC, health_service_id ASC;",
    ].join(' '),
    { envName: undefined, remote: true },
  );

  console.log(`Reading stored areas from ${targetDb} (${args.env})...`);
  const [existingSubdistricts, existingUnits, existingVillages] = runWranglerD1Json(
    targetDb,
    [
      'SELECT code, name_th, name_en, postal_code FROM subdistricts ORDER BY code;',
      'SELECT code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active FROM units ORDER BY code;',
      'SELECT code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active FROM villages ORDER BY code;',
    ].join(' '),
    { envName: args.env, remote: args.remote },
  );

  const { sql, changes } = planAreaImport({
    subdistricts,
    healthServices,
    villages,
    villageUnitPairs,
    existingSubdistricts,
    existingUnits,
    existingVillages,
  });

  const outPath = args.out || join(tmpdir(), `3doctor-seed-areas-${args.env}.sql`);
  if (args.apply) {
    assertReviewed(outPath, sql);
  } else {
    writeFileSync(outPath, sql, 'utf8');
  }
  console.log(
    `${args.apply ? 'Reviewed' : 'Generated'} SQL (${subdistricts.length} subdistricts, ${healthServices.length} units, ${villages.length} villages) -> ${outPath}`,
  );

  console.log(
    changes.length === 0
      ? 'Subdistricts, units and villages are the same as in thaiphc.'
      : `Changes (${changes.length}):\n${changes.map((c) => `  ${c}`).join('\n')}`,
  );

  if (!args.apply) {
    console.log('Dry-run complete. Pass --apply to execute against target D1.');
    return;
  }

  const applyArgs = ['exec', 'wrangler', 'd1', 'execute', targetDb, '--file', outPath];
  if (args.env !== 'local') {
    applyArgs.push('--env', args.env);
  }
  if (args.remote) {
    applyArgs.push('--remote');
  }
  execFileSync('pnpm', applyArgs, { stdio: 'inherit' });
  console.log(`Applied area master data cleanly to ${targetDb} (${args.env}).`);
  if (changes.length > 0) {
    console.log(
      'Stored NCDS, CARB and ELDERLY_OK rows keep their unit until a Forced Re-Resolve (docs/deployment.md, section 7.1).',
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
