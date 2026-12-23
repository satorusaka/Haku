-- HAK-616: a button on a list's row names the row it is on. Commands for different rows of one device neither replace nor
-- hold up each other, as a group's members don't.
ALTER TABLE haku_v1.runtime_commands ADD COLUMN row_key text CHECK (char_length(row_key) BETWEEN 1 AND 256);
DROP INDEX haku_v1.one_queued_command_per_action;
CREATE UNIQUE INDEX one_queued_command_per_action ON haku_v1.runtime_commands
  (resource_id, action, (row_key IS NOT NULL), (coalesce(row_key, args ->> 'member', ''))) WHERE status = 'accepted';

DO $grant$
BEGIN
  EXECUTE format('GRANT INSERT (row_key) ON haku_v1.runtime_commands TO %I', current_setting('haku_v1.serving_role')::name);
END
$grant$;
