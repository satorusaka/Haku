-- Widget format 2 is gone (HAK-329): a server runs widget format 3 only. The format 2 built-ins earlier migrations
-- seeded are deleted. A database that still publishes format 2 widgets, or holds an extension release that ships them,
-- is a live v2 installation: it stops here, since the cutover is a fresh v3 install (HAK-276), never an upgrade.
DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM haku_v1.display_revision_widgets AS placed
    JOIN haku_v1.widget_definitions AS definition ON definition.id = placed.definition_id
    WHERE definition.format_version = 2
  ) OR EXISTS (
    SELECT 1 FROM haku_v1.extension_release_widgets AS shipped
    JOIN haku_v1.widget_definitions AS definition ON definition.id = shipped.definition_id
    WHERE definition.format_version = 2
  ) THEN
    RAISE EXCEPTION 'This database publishes widget format 2. Install Haku fresh for widget format 3 (HAK-276).';
  END IF;
END
$check$;

ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
UPDATE haku_v1.widget_definitions SET active_version_id = NULL, previous_version_id = NULL WHERE format_version = 2;
DELETE FROM haku_v1.widget_version_releases
  WHERE definition_id IN (SELECT id FROM haku_v1.widget_definitions WHERE format_version = 2);
DELETE FROM haku_v1.widget_versions
  WHERE definition_id IN (SELECT id FROM haku_v1.widget_definitions WHERE format_version = 2);
DELETE FROM haku_v1.widget_definitions WHERE format_version = 2;

ALTER TABLE haku_v1.widget_definitions ALTER COLUMN format_version SET DEFAULT 3;
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT widget_definitions_format_version_check;
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT widget_definitions_format_version_check CHECK (format_version = 3);
ALTER TABLE haku_v1.widget_versions DROP CONSTRAINT widget_versions_artifact_check;
ALTER TABLE haku_v1.widget_versions ADD CONSTRAINT widget_versions_artifact_check CHECK (
  jsonb_typeof(artifact) = 'object'
  AND artifact ? 'formatVersion' AND artifact ? 'release'
  AND artifact->'formatVersion' = '3'::jsonb
  AND artifact->>'release' = release
);
