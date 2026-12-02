-- The icon an integration suggests for each resource, a name from the Haku icon set (packages/contracts/src/v2-icons.ts).
-- Studio starts a widget's icon setting with it when the widget is bound. NULL when the integration suggests none.
ALTER TABLE haku_v1.resources
  ADD COLUMN icon text CHECK (icon ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND octet_length(icon) <= 64);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (icon), UPDATE (icon) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
