-- HAK-607: Haku reports on itself to widgets through a connection of its own, made when the server starts. There is at
-- most one, and the Owner's pages leave it out.
ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_kind;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_kind
  CHECK (kind IN ('home-assistant', 'extension', 'haku') OR (kind IN ('calendar-sets', 'http-json', 'adapter') AND retired_at IS NOT NULL));
CREATE UNIQUE INDEX integration_haku ON haku_v1.integrations (kind) WHERE kind = 'haku' AND retired_at IS NULL;

-- When a connection stopped being ready, whichever state it has been through since: each retry goes back to
-- 'connecting', which must not start the count again. Null while it is ready or turned off.
ALTER TABLE haku_v1.integrations ADD COLUMN not_ready_since timestamptz;
UPDATE haku_v1.integrations SET not_ready_since = statement_timestamp() WHERE status NOT IN ('ready', 'disabled');

CREATE FUNCTION haku_v1.track_integration_trouble() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.not_ready_since := CASE WHEN NEW.status IN ('ready', 'disabled') THEN NULL
    WHEN TG_OP = 'UPDATE' AND OLD.not_ready_since IS NOT NULL THEN OLD.not_ready_since
    ELSE statement_timestamp() END;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION haku_v1.track_integration_trouble() FROM PUBLIC;
CREATE TRIGGER track_integration_trouble BEFORE INSERT OR UPDATE OF status ON haku_v1.integrations
  FOR EACH ROW EXECUTE FUNCTION haku_v1.track_integration_trouble();
