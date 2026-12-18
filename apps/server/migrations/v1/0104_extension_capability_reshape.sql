-- An extension may change the schema of a capability it owns (HAK-389 follow-up), unless a widget from outside the
-- extension reads it. The server updates the recorded digest when that happens.
DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (schema_digest) ON haku_v1.extension_capabilities TO %I', serving_role);
END
$grant$;
