-- The installed release whose widgets this Haku can't draw, and since when (HAK-713). Set when the server starts.
ALTER TABLE haku_v1.extensions
  ADD COLUMN outdated_version text,
  ADD COLUMN outdated_since timestamptz,
  ADD CHECK ((outdated_version IS NULL) = (outdated_since IS NULL));

DO $grant$
BEGIN
  EXECUTE format('GRANT UPDATE (outdated_version, outdated_since) ON haku_v1.extensions TO %I', current_setting('haku_v1.serving_role')::name);
END
$grant$;
