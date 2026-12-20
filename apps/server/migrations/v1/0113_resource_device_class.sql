-- The provider's kind of device, such as Home Assistant's `battery` or `energy` device class (HAK-491). Studio lists the
-- resources that suit a widget preset first by it. NULL when the provider gives none.
ALTER TABLE haku_v1.resources
  ADD COLUMN device_class text CHECK (device_class ~ '^[a-z0-9_]{1,32}$');

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (device_class), UPDATE (device_class) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
