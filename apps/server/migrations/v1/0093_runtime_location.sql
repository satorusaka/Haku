-- The Owner's location choice for a connection that runs extension code (ADR-041, HAK-207): 'coarse' gives the module an
-- approximate household location (about 1 km) even when its release asks for a precise one. NULL grants what it asks.
ALTER TABLE haku_v1.integrations ADD COLUMN runtime_location text CHECK (runtime_location = 'coarse');

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (runtime_location) ON haku_v1.integrations TO %I', serving_role);
END
$grant$;
