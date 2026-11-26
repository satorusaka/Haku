ALTER TABLE haku_v1.display_drafts
  ADD COLUMN parked_positions jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(parked_positions) = 'array' AND jsonb_array_length(parked_positions) <= 200);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (parked_positions) ON haku_v1.display_drafts TO %I', serving_role);
END
$grant$;
