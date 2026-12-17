-- Calendar colours (HAK-371; Jimmy, 17 December 2026: "Once per calendar, in Studio"). Each calendar resource has one
-- colour from the calendar palette (calendarColors in packages/contracts/src/v3/calendar-range.ts), and every widget
-- that shows the calendar paints it in that colour, whatever its place in the widget's list.
--   color           the Owner's choice in Studio; NULL leaves it automatic.
--   reported_color  the provider's own colour mapped onto the palette, when the integration reports one.
--   auto_color      the colour fewest live calendars have, given once when the resource first offers calendar ranges,
--                   so a household's calendars start out apart and keep their colour.
-- The colour a calendar shows is COALESCE(color, reported_color, auto_color).
ALTER TABLE haku_v1.resources
  ADD COLUMN color text CHECK (color IN ('amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey')),
  ADD COLUMN reported_color text CHECK (reported_color IN ('amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey')),
  ADD COLUMN auto_color text CHECK (auto_color IN ('amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey'));

CREATE FUNCTION haku_v1.assign_calendar_color() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, haku_v1 AS $function$
BEGIN
  IF NEW.auto_color IS NULL AND 'calendar.range.v1' = ANY(NEW.capabilities) THEN
    -- Earlier rows of the same statement are visible here, so a catalog's calendars spread across the palette too.
    SELECT palette.color INTO NEW.auto_color
    FROM unnest(ARRAY['amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey']) WITH ORDINALITY AS palette(color, slot)
    LEFT JOIN haku_v1.resources AS other ON other.id <> NEW.id AND other.retired_at IS NULL
      AND 'calendar.range.v1' = ANY(other.capabilities)
      AND COALESCE(other.color, other.reported_color, other.auto_color) = palette.color
    GROUP BY palette.color, palette.slot
    ORDER BY count(other.id), palette.slot
    LIMIT 1;
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER assign_calendar_color
BEFORE INSERT OR UPDATE OF capabilities ON haku_v1.resources
FOR EACH ROW
EXECUTE FUNCTION haku_v1.assign_calendar_color();

REVOKE ALL ON FUNCTION haku_v1.assign_calendar_color() FROM PUBLIC;

-- Calendars Haku already has get theirs one by one, by integration and catalog order, then by label.
DO $assign$
DECLARE
  calendar uuid;
BEGIN
  FOR calendar IN
    SELECT resource.id FROM haku_v1.resources AS resource
    WHERE resource.retired_at IS NULL AND 'calendar.range.v1' = ANY(resource.capabilities)
    ORDER BY resource.integration_id, resource.catalog_order NULLS LAST, resource.label, resource.id
  LOOP
    UPDATE haku_v1.resources SET capabilities = capabilities WHERE id = calendar;
  END LOOP;
END
$assign$;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (reported_color), UPDATE (color, reported_color) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
