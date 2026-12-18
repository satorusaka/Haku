-- A cover's presenting input (HAK-326) has no published binding: the display events engine fills it with the event's
-- resource while the cover shows. Its commands name no binding position, so the binding key doesn't apply to them
-- (a foreign key with a null column isn't checked). Every other command still names position 0 and its binding.
ALTER TABLE haku_v1.runtime_commands ALTER COLUMN position DROP NOT NULL;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (position) ON haku_v1.runtime_commands TO %I', serving_role);
END
$grant$;
