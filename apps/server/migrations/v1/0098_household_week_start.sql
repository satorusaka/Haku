-- Household week start (HAK-303): the first day of the week that calendars, week lists and dates follow. Automatic
-- follows the household's region, as displays did before.
ALTER TABLE haku_v1.household_settings
  ADD COLUMN week_start text NOT NULL DEFAULT 'auto' CHECK (week_start IN ('auto', 'monday', 'sunday', 'saturday'));

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (week_start) ON haku_v1.household_settings TO %I', serving_role);
END
$grant$;
