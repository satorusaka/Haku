-- HAK-123: an external adapter connection may be linked to the installed extension whose capabilities it provides.
-- A JSON connection always belongs to its extension; Home Assistant never links to one.
DO $link$
DECLARE
  existing name;
BEGIN
  SELECT conname INTO existing FROM pg_constraint
  WHERE conrelid = 'haku_v1.integrations'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) = 'CHECK (((kind = ''http-json''::text) = (extension_id IS NOT NULL)))';
  IF existing IS NULL THEN
    RAISE EXCEPTION 'The integration extension check was not found.';
  END IF;
  EXECUTE format('ALTER TABLE haku_v1.integrations DROP CONSTRAINT %I', existing);
END
$link$;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_extension_link
  CHECK (CASE kind WHEN 'http-json' THEN extension_id IS NOT NULL WHEN 'home-assistant' THEN extension_id IS NULL ELSE true END);
