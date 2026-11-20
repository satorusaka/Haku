DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (password_hash) ON haku_v1.accounts TO %I', serving_role);
END
$grant$;
