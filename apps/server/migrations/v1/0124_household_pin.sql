-- One settings PIN for the household (ADR-029): every display asks for it. Each display's own PIN goes. A new PIN is
-- needed because the display now also gets its length, which the old hashes don't tell.
ALTER TABLE haku_v1.household_settings
  ADD COLUMN pin_salt bytea CHECK (octet_length(pin_salt) = 16),
  ADD COLUMN pin_hash bytea CHECK (octet_length(pin_hash) = 32),
  ADD COLUMN pin_iterations integer CHECK (pin_iterations BETWEEN 10000 AND 1000000),
  ADD COLUMN pin_length integer CHECK (pin_length BETWEEN 4 AND 8),
  ADD CONSTRAINT household_pin_complete CHECK (num_nulls(pin_salt, pin_hash, pin_iterations, pin_length) IN (0, 4));

ALTER TABLE haku_v1.display_settings DROP COLUMN pin_salt, DROP COLUMN pin_hash, DROP COLUMN pin_iterations;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (pin_salt, pin_hash, pin_iterations, pin_length) ON haku_v1.household_settings TO %I', serving_role);
END
$grant$;
