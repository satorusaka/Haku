ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_retirement_state;

ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_credential_state CHECK (
  (retired_at IS NULL AND secret_envelope IS NOT NULL)
  OR (secret_envelope IS NULL AND NOT enabled AND status = 'disabled'
    AND connection_generation IS NULL AND catalog_sequence = 0)
);
