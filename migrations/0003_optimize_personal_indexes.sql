-- 3Doctor Dashboard v6.1.1 — D1 Free Tier Write-Budget Index Optimization (ADR-0008)
--
-- Cloudflare D1 counts each modified secondary index entry as +1 row written toward
-- the 100,000 rows written/day Free Tier quota (while allowing 5,000,000 rows read/day).
-- Dropping the 5 lower-selectivity secondary indexes on `personal_records` reduces
-- Stage 1/Stage 2 write amplification by ~3x while keeping:
--   - `idx_personal_active_hospcode` (primary สังกัดหน่วยบริการ + ตำบล filter)
--   - `idx_personal_cid_hmac` (exact 13-digit national ID blind-index lookup)

DROP INDEX IF EXISTS idx_personal_active_tambon;
DROP INDEX IF EXISTS idx_personal_active_detail_pending;
DROP INDEX IF EXISTS idx_personal_active_status;
DROP INDEX IF EXISTS idx_personal_active_elderly_osk;
DROP INDEX IF EXISTS idx_personal_active_scan;
