-- Device-first pairing (HAK-405, doc 01 in P-HAK-13): every kiosk opens /display, shows a short code, and the Owner
-- adds it in Studio by that code. Pairing links (a long one-off URL per display) are gone.
DROP TABLE haku_v1.display_pairing_links;

CREATE TABLE haku_v1.display_requests (
  id uuid PRIMARY KEY,
  secret_digest bytea NOT NULL UNIQUE CHECK (octet_length(secret_digest) = 32),
  -- The live code is kept readable so Studio's tray can show it (decided 18 Dec 2026); it grants nothing by itself.
  code text NOT NULL UNIQUE CHECK (code ~ '^[2-9A-HJKMNP-Z]{6}$'),
  code_expires_at timestamptz NOT NULL,
  screen jsonb NOT NULL,
  client jsonb NOT NULL,
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'approved', 'denied')),
  display_id uuid REFERENCES haku_v1.displays (id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  last_seen_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CHECK ((state = 'approved') = (display_id IS NOT NULL AND approved_at IS NOT NULL))
);

-- What a paired screen says about itself, for the display overview (HAK-412): the browser it is, and the page it shows.
ALTER TABLE haku_v1.display_pairings
  ADD COLUMN client jsonb,
  ADD COLUMN screen jsonb,
  ADD COLUMN app_version text CHECK (char_length(app_version) BETWEEN 1 AND 64),
  ADD COLUMN showing_revision_id uuid,
  ADD COLUMN showing_page_id text,
  ADD COLUMN showing_since timestamptz;

-- Studio's notification tray: everything at or before read_through counts as read, per account.
CREATE TABLE haku_v1.account_notification_reads (
  account_id uuid PRIMARY KEY REFERENCES haku_v1.accounts (id),
  read_through timestamptz NOT NULL
);

-- The display overview's Activity card reads the audit entries that name one display (HAK-412).
CREATE INDEX audit_history_targets_idx ON haku_v1.audit_history USING gin (target_ids);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT, UPDATE (code, code_expires_at, state, display_id, approved_at, last_seen_at) ON haku_v1.display_requests TO %I', serving_role);
  EXECUTE format('GRANT INSERT (client), UPDATE (screen, app_version, showing_revision_id, showing_page_id, showing_since) ON haku_v1.display_pairings TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE (read_through) ON haku_v1.account_notification_reads TO %I', serving_role);
  -- Move a display to another Space (HAK-412).
  EXECUTE format('GRANT UPDATE (space_id) ON haku_v1.displays TO %I', serving_role);
END
$grant$;
