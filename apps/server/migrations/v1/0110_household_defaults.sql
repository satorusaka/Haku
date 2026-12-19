-- Household defaults (HAK-472, doc 00 in P-HAK-17): the calendars, holidays calendar, weather source and media player
-- that widgets follow. The calendar list is ordered and has no limit. With add_new_calendars on, a calendar that a
-- connection adds later joins the end of the list. A null weather source or media player means Automatic: the first
-- usable one. A retired resource leaves every default it was in.
ALTER TABLE haku_v1.household_settings
  ADD COLUMN add_new_calendars boolean NOT NULL DEFAULT true,
  ADD COLUMN holiday_calendar_id uuid REFERENCES haku_v1.resources (id) ON DELETE SET NULL,
  ADD COLUMN weather_resource_id uuid REFERENCES haku_v1.resources (id) ON DELETE SET NULL,
  ADD COLUMN media_player_resource_id uuid REFERENCES haku_v1.resources (id) ON DELETE SET NULL;

CREATE TABLE haku_v1.household_calendars (
  resource_id uuid PRIMARY KEY REFERENCES haku_v1.resources (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0)
);
CREATE INDEX household_calendars_by_position ON haku_v1.household_calendars (position);

-- Calendars already connected start the list, in the order the resource picker shows them.
INSERT INTO haku_v1.household_calendars (resource_id, position)
SELECT resource.id, (row_number() OVER (ORDER BY resource.catalog_order NULLS LAST, lower(resource.label), resource.id) - 1)::integer
FROM haku_v1.resources AS resource
JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
WHERE resource.retired_at IS NULL AND 'calendar.range.v1' = ANY(resource.capabilities);

CREATE FUNCTION haku_v1.join_household_calendars() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  IF NEW.retired_at IS NULL AND 'calendar.range.v1' = ANY(NEW.capabilities)
    AND (TG_OP = 'INSERT' OR NOT ('calendar.range.v1' = ANY(OLD.capabilities)))
    AND (SELECT add_new_calendars FROM haku_v1.household_settings WHERE singleton) THEN
    INSERT INTO haku_v1.household_calendars (resource_id, position)
    SELECT NEW.id, COALESCE(max(position) + 1, 0) FROM haku_v1.household_calendars
    ON CONFLICT (resource_id) DO NOTHING;
  END IF;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION haku_v1.join_household_calendars() FROM PUBLIC;

CREATE TRIGGER join_household_calendars
AFTER INSERT OR UPDATE OF capabilities ON haku_v1.resources
FOR EACH ROW EXECUTE FUNCTION haku_v1.join_household_calendars();

CREATE FUNCTION haku_v1.leave_household_defaults() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  IF NEW.retired_at IS NOT NULL OR NOT ('calendar.range.v1' = ANY(NEW.capabilities)) THEN
    DELETE FROM haku_v1.household_calendars WHERE resource_id = NEW.id;
    UPDATE haku_v1.household_settings SET holiday_calendar_id = NULL WHERE singleton AND holiday_calendar_id = NEW.id;
  END IF;
  IF NEW.retired_at IS NOT NULL OR NOT ('weather.forecast.v1' = ANY(NEW.capabilities)) THEN
    UPDATE haku_v1.household_settings SET weather_resource_id = NULL WHERE singleton AND weather_resource_id = NEW.id;
  END IF;
  IF NEW.retired_at IS NOT NULL OR NOT ('media.playback.v1' = ANY(NEW.capabilities)) THEN
    UPDATE haku_v1.household_settings SET media_player_resource_id = NULL WHERE singleton AND media_player_resource_id = NEW.id;
  END IF;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION haku_v1.leave_household_defaults() FROM PUBLIC;

CREATE TRIGGER leave_household_defaults
AFTER UPDATE OF capabilities, retired_at ON haku_v1.resources
FOR EACH ROW
WHEN (OLD.capabilities IS DISTINCT FROM NEW.capabilities OR OLD.retired_at IS DISTINCT FROM NEW.retired_at)
EXECUTE FUNCTION haku_v1.leave_household_defaults();

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (add_new_calendars, holiday_calendar_id, weather_resource_id, media_player_resource_id) ON haku_v1.household_settings TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON haku_v1.household_calendars TO %I', serving_role);
END
$grant$;
