-- 3Doctor Dashboard — Every field of the registry list and form (#190, ADR-0027 decision 11)
--
-- `source_fields_json` holds what the source sends about a person and no column holds in full:
-- {"form": {...}, "list": {...}}, each by the name that the source uses. "form" has the raw codes
-- of the fields whose label is in a column, and every field that the code does not know. "list" is
-- there only when the row of the list has a cell that no column holds in full.
--
-- A value with a national ID is stored as AES-256-GCM ciphertext (`PERSONAL_PII_KEY`), like
-- `cid_encrypted`. No CHECK can test that: ciphertext in hex can hold 13 digits in a row by chance.
--
-- A row without "form" (most often NULL) had no details fetched since this migration. A refresh
-- fills it.
--
-- The Worker deployed before this change does not read or write the column, so apply this first.

ALTER TABLE personal_records ADD COLUMN source_fields_json TEXT;
