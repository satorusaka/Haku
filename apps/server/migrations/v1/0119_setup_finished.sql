-- HAK-531: when the Owner finished, or left, the guided first-time setup. Studio opens it until then.
ALTER TABLE haku_v1.installation ADD COLUMN setup_finished_at timestamptz;

-- A household that already shows a page has nothing left to set up.
UPDATE haku_v1.installation SET setup_finished_at = statement_timestamp()
WHERE owner_user_id IS NOT NULL AND EXISTS (SELECT 1 FROM haku_v1.displays WHERE active_revision_id IS NOT NULL);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (setup_finished_at) ON haku_v1.installation TO %I', serving_role);
END
$grant$;
