-- Every new calendar starts on (Settings › Calendars), so the Add new calendars setting goes. A calendar the Owner
-- switched off is remembered, and stays off if it goes away and comes back.
CREATE TABLE haku_v1.household_calendars_off (
  resource_id uuid PRIMARY KEY REFERENCES haku_v1.resources (id) ON DELETE CASCADE
);

-- Calendars left out of the list were switched off. One that is away now counts too if new ones were kept out.
INSERT INTO haku_v1.household_calendars_off (resource_id)
SELECT resource.id FROM haku_v1.resources AS resource
CROSS JOIN haku_v1.household_settings AS household
WHERE household.singleton AND 'calendar.range.v1' = ANY(resource.capabilities)
  AND (resource.retired_at IS NULL OR NOT household.add_new_calendars)
  AND resource.id IS DISTINCT FROM household.holiday_calendar_id
  AND NOT EXISTS (SELECT 1 FROM haku_v1.household_calendars AS listed WHERE listed.resource_id = resource.id);

CREATE OR REPLACE FUNCTION haku_v1.join_household_calendars() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  IF NEW.retired_at IS NULL AND 'calendar.range.v1' = ANY(NEW.capabilities)
    AND (TG_OP = 'INSERT' OR OLD.retired_at IS NOT NULL OR NOT ('calendar.range.v1' = ANY(OLD.capabilities)))
    AND NOT EXISTS (SELECT 1 FROM haku_v1.household_calendars_off WHERE resource_id = NEW.id) THEN
    INSERT INTO haku_v1.household_calendars (resource_id, position)
    SELECT NEW.id, COALESCE(max(position) + 1, 0) FROM haku_v1.household_calendars
    ON CONFLICT (resource_id) DO NOTHING;
  END IF;
  RETURN NULL;
END
$function$;

ALTER TABLE haku_v1.household_settings DROP COLUMN add_new_calendars;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.household_calendars_off TO %I', serving_role);
END
$grant$;
