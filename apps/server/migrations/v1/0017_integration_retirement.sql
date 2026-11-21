ALTER TABLE haku_v1.integrations
  ALTER COLUMN secret_envelope DROP NOT NULL,
  ADD COLUMN retired_at timestamptz,
  ADD CONSTRAINT integration_retirement_state CHECK (
    (retired_at IS NULL AND secret_envelope IS NOT NULL)
    OR (retired_at IS NOT NULL AND secret_envelope IS NULL AND NOT enabled AND status = 'disabled'
      AND connection_generation IS NULL AND catalog_sequence = 0)
  );

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (retired_at) ON haku_v1.integrations TO %I', serving_role);
END
$grant$;
