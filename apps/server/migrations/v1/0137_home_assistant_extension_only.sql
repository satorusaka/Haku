-- HAK-524: Home Assistant connects only through its bundled extension. The server moves a connection there when it
-- starts, up to the version before this one. One that never moved, because the move was turned off or its saved sign-in
-- couldn't be read, stops the upgrade: nothing here can read its token.
DO $check$
DECLARE
  left_behind text;
BEGIN
  SELECT string_agg(name, ', ' ORDER BY name) INTO left_behind FROM haku_v1.integrations
  WHERE kind = 'home-assistant' AND retired_at IS NULL;
  IF left_behind IS NOT NULL THEN
    RAISE EXCEPTION 'This version connects to Home Assistant only through its extension, and these connections haven’t moved to it: %. Start the earlier version once without HAKU_HOME_ASSISTANT_EXTENSION=off, or remove them in Studio there, then upgrade again.', left_behind;
  END IF;
END
$check$;

ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_kind;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_kind
  CHECK (kind IN ('extension', 'haku') OR (kind IN ('home-assistant', 'calendar-sets', 'http-json', 'adapter') AND retired_at IS NOT NULL));

-- With nothing left to move, a connection stays with the provider and extension it was made for (as before 0127).
DROP TRIGGER integrations_keep_provider_instance ON haku_v1.integrations;
DROP FUNCTION haku_v1.keep_provider_instance();
DO $grant$
BEGIN
  EXECUTE format('REVOKE UPDATE (kind, extension_id, provider_instance_id) ON haku_v1.integrations FROM %I', current_setting('haku_v1.serving_role')::name);
END
$grant$;
