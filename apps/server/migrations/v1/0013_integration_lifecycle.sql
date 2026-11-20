ALTER TABLE haku_v1.integrations
  ADD COLUMN status text NOT NULL DEFAULT 'connecting'
    CHECK (status IN ('connecting', 'ready', 'offline', 'invalidCredentials', 'incompatible', 'disabled')),
  ADD COLUMN last_good_at timestamptz;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (enabled, status, last_good_at) ON haku_v1.integrations TO %I', serving_role);
END
$grant$;
