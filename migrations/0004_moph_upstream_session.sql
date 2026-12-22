-- 3Doctor Dashboard v6.1.2 — Encrypted Upstream MOPH CI4 Session Cache (#24)
--
-- Single-row cache storing the active `3doctor.hss.moph.go.th` CodeIgniter 4
-- cookie jar encrypted with AES-256-GCM (HKDF subkey derived from Worker Secret
-- `PERSONAL_PII_KEY` with domain separation `moph-upstream-session-v1`, 20-min TTL).
-- Shared across `/api/sync/fetch-raw` and `/api/sync/personal/sync-*-batch` so
-- multi-module and multi-batch sync runs reuse ONE upstream login instead of
-- logging in repeatedly on every request.

CREATE TABLE IF NOT EXISTS moph_upstream_session (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cookies_encrypted TEXT NOT NULL CHECK (cookies_encrypted LIKE 'v1:%'),
  expires_at INTEGER NOT NULL CHECK (expires_at > 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
