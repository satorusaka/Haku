-- The installed community release that the community catalog blocked, why, and since when (HAK-764).
ALTER TABLE haku_v1.extensions
  ADD COLUMN blocked_version text,
  ADD COLUMN blocked_reason text,
  ADD COLUMN blocked_since timestamptz,
  ADD CHECK (num_nonnulls(blocked_version, blocked_reason, blocked_since) IN (0, 3));

DO $grant$
BEGIN
  EXECUTE format('GRANT UPDATE (blocked_version, blocked_reason, blocked_since) ON haku_v1.extensions TO %I', current_setting('haku_v1.serving_role')::name);
END
$grant$;
