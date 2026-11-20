DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (enabled) ON haku_v1.accounts TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (name, archived) ON haku_v1.spaces TO %I', serving_role);
  EXECUTE format('GRANT DELETE ON haku_v1.space_memberships TO %I', serving_role);
END
$grant$;
