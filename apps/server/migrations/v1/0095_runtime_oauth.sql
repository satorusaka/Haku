-- A runtime connection's OAuth tokens (HAK-212), sealed by the server. Null when the Owner hasn't signed in.
ALTER TABLE haku_v1.integrations ADD COLUMN runtime_oauth text CHECK (runtime_oauth IS NULL OR octet_length(runtime_oauth) <= 16384);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (runtime_oauth) ON haku_v1.integrations TO %I', serving_role);
END
$grant$;
