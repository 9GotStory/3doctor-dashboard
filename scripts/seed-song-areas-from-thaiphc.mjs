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
 *   # Apply directly to target D1 (after migration 0006 is applied)
 *   node scripts/seed-song-areas-from-thaiphc.mjs --env staging --remote --apply
 */

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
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

/** The unit of a waiting person: that of the village, as when the list is stored. */
const WAITING_UNIT = `COALESCE((
  SELECT v.unit_code
  FROM villages v
  INNER JOIN units u ON u.code = v.unit_code AND u.active = 1 AND ${NOT_OFFICE}
  WHERE v.active = 1
    AND v.tambon = elderly_wait_records.tambon
    AND v.village_no = CAST(ltrim(replace(coalesce(json_extract(elderly_wait_records.record_json, '$."หมู่ที่"'), ''), '''', ''), '0') AS INTEGER)
  LIMIT 1
), '')`;

/** The tambons of an account: those of its active units and of their villages, sorted. */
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

const isActive = (row) => Number(row.active) === 1;

/** What the import changes in one stored row, in words. Without a stored row it is new. */
function describeChanges(existing, next) {
  if (!existing) return ['new'];
  return [
    ...(isActive(existing) ? [] : ['switched on']),
    ...Object.entries(next)
      .filter(([field, value]) => String(existing[field] ?? '') !== String(value))
      .map(([field, value]) => `${field} "${existing[field] ?? ''}" -> "${value}"`),
  ];
}

/**
 * Compares thaiphc with the target. thaiphc always wins, also over a stored unit of a village, and
 * what it no longer has is switched off (ADR-0023). Returns the SQL and a line for every change.
 */
export function planAreaImport({
  subdistricts,
  healthServices,
  villages,
  villageUnitPairs,
  existingUnits,
  existingVillages,
}) {
  // An empty answer would switch everything off
  const lists = { subdistricts, healthServices, villages, villageUnitPairs };
  for (const [name, rows] of Object.entries(lists)) {
    if (!rows?.length) throw new Error(`thaiphc returned no ${name}: nothing is imported.`);
  }

  const changes = [];
  const lines = [
    '-- Generated by scripts/seed-song-areas-from-thaiphc.mjs (ADR-0009, ADR-0023)',
    '',
  ];

  // Preserve existing `units.code` PK values (e.g. '6414' or '06414') when matching legacy_5digit_code
  const existingCodeByNorm = new Map();
  for (const u of existingUnits) {
    const norm = normalizeNumericCode(u.code);
    if (norm) existingCodeByNorm.set(norm, String(u.code));
  }
  const units = healthServices.map((hs) => {
    const legacy5 = String(hs.legacy_5digit_code || '').trim();
    const norm = normalizeNumericCode(legacy5 || hs.code);
    return {
      code: existingCodeByNorm.get(norm) || norm || String(hs.code).trim(),
      legacy5,
      subdistrictCode: hs.subdistrict_code || '',
      fields: {
        name: hs.name_th,
        tambon: hs.subdistrict_name_th,
        hospcode9: String(hs.code).trim(),
        service_type: hs.health_service_type_name_th || '',
      },
    };
  });
  const unitCodeByHospcode9 = new Map(units.map((u) => [u.fields.hospcode9, u.code]));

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
  const places = villages.flatMap((v) => {
    const vNo = Number.parseInt(String(v.village_no), 10);
    const sdCode = String(v.subdistrict_code || '').trim();
    if (!sdCode || !Number.isInteger(vNo)) return [];
    const hospcode9 = hospcodeByVillage.get(`${sdCode}|${vNo}`) || '';
    return [
      {
        code: String(v.code),
        code8: v.village_code_8digit || '',
        sdCode,
        vNo,
        name: v.name_th,
        isPrimary: primaryLocations.has(`${hospcode9}|${sdCode}|${vNo}`) ? 1 : 0,
        fields: {
          tambon: v.subdistrict_name_th,
          village_no: vNo,
          unit_code: unitCodeByHospcode9.get(hospcode9) ?? '',
        },
      },
    ];
  });

  // 1. What thaiphc no longer has goes first: its 9-digit code may have moved to another unit
  const switchOff = (table, existing, kept, describe) => {
    const codes = new Set(kept.map((row) => row.code));
    for (const row of existing) {
      if (!isActive(row) || codes.has(String(row.code))) continue;
      changes.push(`${describe(row)}: no longer in thaiphc, switched off`);
      lines.push(
        `UPDATE ${table} SET active = 0, updated_at = ${NOW} WHERE code = ${sqlString(row.code)};`,
      );
    }
  };
  switchOff('units', existingUnits, units, (u) => `unit ${u.code} ${u.name}`);
  switchOff(
    'villages',
    existingVillages,
    places,
    (v) => `village ${v.tambon} หมู่ ${v.village_no} (${v.code})`,
  );
  lines.push('');

  // 2. Subdistricts (8)
  for (const sd of subdistricts) {
    lines.push(
      `INSERT INTO subdistricts (code, name_th, name_en, postal_code, updated_at) VALUES (${sqlString(sd.code)}, ${sqlString(sd.name_th)}, ${sqlString(sd.name_en || '')}, ${sqlString(sd.postal_code || '')}, ${NOW}) ON CONFLICT(code) DO UPDATE SET name_th = excluded.name_th, name_en = excluded.name_en, postal_code = excluded.postal_code, updated_at = excluded.updated_at;`,
    );
  }
  lines.push('');

  // 3. Units (18, with the district office)
  const unitByCode = new Map(existingUnits.map((u) => [String(u.code), u]));
  for (const { code, legacy5, subdistrictCode, fields } of units) {
    for (const change of describeChanges(unitByCode.get(code), fields)) {
      changes.push(`unit ${code} ${fields.name}: ${change}`);
    }
    lines.push(
      `INSERT INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active, updated_at) VALUES (${sqlString(code)}, ${sqlString(fields.name)}, ${sqlString(fields.tambon)}, ${sqlString(fields.hospcode9)}, ${sqlString(legacy5)}, ${sqlString(fields.service_type)}, ${sqlString(subdistrictCode)}, 1, ${NOW}) ON CONFLICT(code) DO UPDATE SET name = excluded.name, tambon = excluded.tambon, hospcode9 = excluded.hospcode9, legacy_5digit_code = excluded.legacy_5digit_code, service_type = excluded.service_type, subdistrict_code = excluded.subdistrict_code, active = 1, updated_at = excluded.updated_at;`,
    );
  }
  lines.push('');

  // 4. Villages (85), each with one unit
  const villageByCode = new Map(existingVillages.map((v) => [String(v.code), v]));
  for (const { code, code8, sdCode, vNo, name, isPrimary, fields } of places) {
    for (const change of describeChanges(villageByCode.get(code), fields)) {
      changes.push(`village ${fields.tambon} หมู่ ${vNo} (${code}): ${change}`);
    }
    lines.push(
      `INSERT INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active, updated_at) VALUES (${sqlString(code)}, ${sqlString(code8)}, ${sqlString(sdCode)}, ${sqlString(fields.tambon)}, ${vNo}, ${sqlString(name)}, ${sqlString(fields.unit_code)}, ${isPrimary}, 1, ${NOW}) ON CONFLICT(code) DO UPDATE SET village_code_8digit = excluded.village_code_8digit, subdistrict_code = excluded.subdistrict_code, tambon = excluded.tambon, village_no = excluded.village_no, name_th = excluded.name_th, unit_code = excluded.unit_code, is_primary_location = excluded.is_primary_location, active = 1, updated_at = excluded.updated_at;`,
    );
  }
  lines.push('');

  // 5. What is derived from the areas: the unit of the waiting list and the tambons of accounts.
  //    The other datasets take their unit when they are stored (Forced Re-Resolve).
  lines.push(
    `UPDATE elderly_wait_records SET unit_code = ${WAITING_UNIT} WHERE sync_run_id IN (SELECT active_run_id FROM sync_meta WHERE module_key = 'ELDERLY_WAIT' AND active_run_id IS NOT NULL) AND unit_code != ${WAITING_UNIT};`,
    `UPDATE users SET tambon = ${ACCOUNT_TAMBONS}, updated_at = ${NOW} WHERE role IN ('UNIT_ADMIN', 'STAFF') AND unit_code != '' AND tambon != ${ACCOUNT_TAMBONS};`,
  );

  return { sql: `${lines.join('\n')}\n`, changes };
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

  console.log(`Reading stored units and villages from ${targetDb} (${args.env})...`);
  const [existingUnits, existingVillages] = runWranglerD1Json(
    targetDb,
    'SELECT code, name, tambon, hospcode9, service_type, active FROM units ORDER BY code; SELECT code, tambon, village_no, unit_code, active FROM villages ORDER BY code;',
    { envName: args.env, remote: args.remote },
  );

  const { sql, changes } = planAreaImport({
    subdistricts,
    healthServices,
    villages,
    villageUnitPairs,
    existingUnits,
    existingVillages,
  });

  const outPath = args.out || join(tmpdir(), `3doctor-seed-areas-${args.env}.sql`);
  writeFileSync(outPath, sql, 'utf8');
  console.log(
    `Generated SQL (${subdistricts.length} subdistricts, ${healthServices.length} units, ${villages.length} villages) -> ${outPath}`,
  );

  console.log(
    changes.length === 0
      ? 'thaiphc and the target are the same.'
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
