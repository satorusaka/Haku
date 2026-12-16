-- The provider's own icon when Haku has no Material Symbols drawing for it, such as Home Assistant's `mdi:ray-vertex`
-- (HAK-301). `icon` then holds Haku's suggestion; Studio can name the icon the provider shows. NULL otherwise.
ALTER TABLE haku_v1.resources
  ADD COLUMN requested_icon text CHECK (requested_icon ~ '^[a-z0-9]+:[a-z0-9]+(?:[-_][a-z0-9]+)*$' AND octet_length(requested_icon) <= 128);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (requested_icon), UPDATE (requested_icon) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
