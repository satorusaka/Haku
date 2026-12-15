-- Widget format 3 in the production server (ADR-042, HAK-295). A definition belongs to one widget format, so a v3
-- built-in can share its key with the v2 built-in it replaces until v2 is removed (HAK-276).
ALTER TABLE haku_v1.widget_definitions
  ADD COLUMN format_version smallint NOT NULL DEFAULT 2 CHECK (format_version IN (2, 3));
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT widget_definitions_key_key;
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT widget_definitions_format_key UNIQUE (format_version, key);

-- v2 built-ins are seeded active by migrations. v3 built-ins are seeded by a v3 server when it starts.
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (format_version <> 2 OR key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));

ALTER TABLE haku_v1.widget_versions DROP CONSTRAINT widget_versions_artifact_check;
ALTER TABLE haku_v1.widget_versions ADD CONSTRAINT widget_versions_artifact_check CHECK (
  jsonb_typeof(artifact) = 'object'
  AND artifact ? 'formatVersion' AND artifact ? 'release'
  AND artifact->'formatVersion' IN ('2'::jsonb, '3'::jsonb)
  AND artifact->>'release' = release
);

-- The trusted measurement of each v3 widget a revision places: targets, bounds and the digest of what was measured.
ALTER TABLE haku_v1.display_revision_widgets
  ADD COLUMN evidence jsonb CHECK (evidence IS NULL OR jsonb_typeof(evidence) = 'object');

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (format_version) ON haku_v1.widget_definitions TO %I', serving_role);
END
$grant$;
