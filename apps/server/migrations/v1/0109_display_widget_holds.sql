-- Displays that kept an older widget version when a new one became active (HAK-463). Switching a widget version
-- republishes the displays that use it; a display that can't take the new version keeps its published revision,
-- pinned to the old version, instead of refusing the switch. The row says why, for the notification tray. It stops
-- counting once the display's active revision no longer pins held_version_id (the display was published again).
CREATE TABLE haku_v1.display_widget_holds (
  display_id uuid NOT NULL REFERENCES haku_v1.displays (id) ON DELETE CASCADE,
  definition_id uuid NOT NULL REFERENCES haku_v1.widget_definitions (id) ON DELETE CASCADE,
  held_version_id uuid NOT NULL,
  target_version_id uuid NOT NULL,
  issues jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(issues) = 'array' AND jsonb_array_length(issues) <= 20),
  held_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (display_id, definition_id)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON haku_v1.display_widget_holds TO %I', serving_role);
END
$grant$;
