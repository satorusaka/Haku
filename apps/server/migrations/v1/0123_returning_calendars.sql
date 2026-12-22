-- A calendar that comes back keeps its resource (HAK-550), so it joins the household's calendars the way a new one does.
CREATE OR REPLACE FUNCTION haku_v1.join_household_calendars() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  IF NEW.retired_at IS NULL AND 'calendar.range.v1' = ANY(NEW.capabilities)
    AND (TG_OP = 'INSERT' OR OLD.retired_at IS NOT NULL OR NOT ('calendar.range.v1' = ANY(OLD.capabilities)))
    AND (SELECT add_new_calendars FROM haku_v1.household_settings WHERE singleton) THEN
    INSERT INTO haku_v1.household_calendars (resource_id, position)
    SELECT NEW.id, COALESCE(max(position) + 1, 0) FROM haku_v1.household_calendars
    ON CONFLICT (resource_id) DO NOTHING;
  END IF;
  RETURN NULL;
END
$function$;

DROP TRIGGER join_household_calendars ON haku_v1.resources;
CREATE TRIGGER join_household_calendars
AFTER INSERT OR UPDATE OF capabilities, retired_at ON haku_v1.resources
FOR EACH ROW EXECUTE FUNCTION haku_v1.join_household_calendars();
