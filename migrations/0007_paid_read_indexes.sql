-- 3Doctor Dashboard v6.4.0 — Paid D1 Composite Read Indexes (ADR-0011, Phase 4A)
--
-- Now that Cloudflare Workers + D1 run on the Paid plan, add targeted composite
-- covering read indexes `(budget_year, sync_run_id, unit_code, tambon)` so SQLite
-- executes unit-scoped lookups and `GROUP BY unit_code` aggregations via covering
-- index scans without touching the main table B-tree, alongside Personal Registry
-- detail sync & analytics indexes for Phase 4C.

CREATE INDEX IF NOT EXISTS idx_ncds_run_unit_tambon
  ON ncds_records (budget_year, sync_run_id, unit_code, tambon);

CREATE INDEX IF NOT EXISTS idx_carb_run_unit_tambon
  ON carb_records (budget_year, sync_run_id, unit_code, tambon);

CREATE INDEX IF NOT EXISTS idx_elderly_wait_run_unit_tambon
  ON elderly_wait_records (budget_year, sync_run_id, unit_code, tambon);

CREATE INDEX IF NOT EXISTS idx_elderly_ok_run_unit_tambon
  ON elderly_ok_records (budget_year, sync_run_id, unit_code, tambon);

CREATE INDEX IF NOT EXISTS idx_personal_active_detail_pending
  ON personal_records (is_active, detail_synced_at, personal_id);

CREATE INDEX IF NOT EXISTS idx_personal_active_elderly_osk
  ON personal_records (is_active, elderly_group, osk_status);
