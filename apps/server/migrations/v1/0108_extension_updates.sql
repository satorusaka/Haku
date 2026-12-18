-- Automatic extension updates (HAK-393, doc 13 in P-HAK-8). The server checks installed extensions daily and applies
-- safe updates between 3 and 5 AM, or only notifies. Everything it needs is kept here, so a restart loses nothing.

-- The household's rule, 'automatic' or 'notify'; an extension can override it.
ALTER TABLE haku_v1.household_settings
  ADD COLUMN extension_update_policy text NOT NULL DEFAULT 'automatic' CHECK (extension_update_policy IN ('automatic', 'notify'));

ALTER TABLE haku_v1.extensions
  ADD COLUMN update_policy text CHECK (update_policy IN ('automatic', 'notify')),
  -- Versions not to offer again: rolled back from, by Haku or the Owner, or skipped by the Owner.
  ADD COLUMN skipped_versions text[] NOT NULL DEFAULT '{}' CHECK (cardinality(skipped_versions) <= 20),
  ADD COLUMN checked_at timestamptz,
  ADD COLUMN next_check_at timestamptz,
  ADD COLUMN check_problem text CHECK (check_problem ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  -- The update found, pinned to the commit and manifest digest first seen, and since when. The cooling-off period
  -- counts from candidate_seen_at; a different commit or digest for the same version stops it until the Owner looks.
  ADD COLUMN candidate_version text,
  ADD COLUMN candidate_commit text CHECK (candidate_commit ~ '^[a-f0-9]{40}$'),
  ADD COLUMN candidate_digest text CHECK (candidate_digest ~ '^[a-f0-9]{64}$'),
  ADD COLUMN candidate_seen_at timestamptz,
  -- Why the update waits for the Owner, or null when it may apply on its own.
  ADD COLUMN candidate_waiting text CHECK (candidate_waiting IN ('major', 'permissions', 'settings', 'releaseChanged', 'releaseRemoved', 'refused')),
  -- After an automatic update: watched until watch_until, rolled back if its connections stop working.
  ADD COLUMN watch_until timestamptz,
  ADD COLUMN watch_from_version text,
  ADD COLUMN watch_healthy uuid[] NOT NULL DEFAULT '{}',
  ADD CHECK ((candidate_version IS NULL) = (candidate_seen_at IS NULL)),
  ADD CHECK ((watch_until IS NULL) = (watch_from_version IS NULL));

-- What happened on its own, for the notification tray and the Extensions page.
CREATE TABLE haku_v1.extension_update_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  extension_id uuid NOT NULL REFERENCES haku_v1.extensions (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('updated', 'rolledBack')),
  from_version text NOT NULL,
  to_version text NOT NULL,
  at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX extension_update_events_at ON haku_v1.extension_update_events (at DESC);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (extension_update_policy) ON haku_v1.household_settings TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (update_policy, skipped_versions, checked_at, next_check_at, check_problem, candidate_version,
    candidate_commit, candidate_digest, candidate_seen_at, candidate_waiting, watch_until, watch_from_version, watch_healthy)
    ON haku_v1.extensions TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.extension_update_events TO %I', serving_role);
END
$grant$;
