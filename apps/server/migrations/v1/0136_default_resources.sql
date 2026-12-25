-- The resource its extension marks as the one new widgets start with (HAK-665), such as Uptime Kuma's whole server rather
-- than one of its groups. Studio reads it when a widget is added; placed widgets keep their own binding.
ALTER TABLE haku_v1.resources
  ADD COLUMN is_default boolean NOT NULL DEFAULT false;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (is_default), UPDATE (is_default) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
