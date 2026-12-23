-- Widget versions restart at 1 before the first release (HAK-577). Widget format 3 is now format 1, with the same
-- shape: stored widgets are relabelled, and pages, settings and pairings stay as they are.

-- widgetPackageDigest (modules/widgets/catalog.ts): JSON as JavaScript writes it, with sorted object keys. JavaScript
-- puts whole-number keys first, in number order.
CREATE FUNCTION pg_temp.canonical_json(value jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $canonical$
  SELECT CASE jsonb_typeof(value)
    WHEN 'object' THEN '{' || coalesce((
      SELECT string_agg(to_json(field.key)::text || ':' || pg_temp.canonical_json(field.value), ','
        ORDER BY CASE WHEN field.key ~ '^(0|[1-9][0-9]{0,8})$' THEN field.key::int END NULLS LAST, field.key COLLATE "C")
      FROM jsonb_each(value) AS field), '') || '}'
    WHEN 'array' THEN '[' || coalesce((
      SELECT string_agg(pg_temp.canonical_json(item.value), ',' ORDER BY item.ordinality)
      FROM jsonb_array_elements(value) WITH ORDINALITY AS item), '') || ']'
    ELSE value::text
  END
$canonical$;

ALTER TABLE haku_v1.widget_versions DROP CONSTRAINT widget_versions_artifact_check;
UPDATE haku_v1.widget_versions SET artifact = jsonb_set(artifact, '{formatVersion}', '1');
UPDATE haku_v1.widget_versions
SET digest = encode(sha256(convert_to(pg_temp.canonical_json(artifact), 'UTF8')), 'hex');
ALTER TABLE haku_v1.widget_versions ADD CONSTRAINT widget_versions_artifact_check CHECK (
  jsonb_typeof(artifact) = 'object'
  AND artifact ? 'formatVersion' AND artifact ? 'release'
  AND artifact->'formatVersion' = '1'::jsonb
  AND artifact->>'release' = release
);

ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT widget_definitions_format_version_check;
ALTER TABLE haku_v1.widget_definitions ALTER COLUMN format_version SET DEFAULT 1;
UPDATE haku_v1.widget_definitions SET format_version = 1;
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT widget_definitions_format_version_check CHECK (format_version = 1);

DROP FUNCTION pg_temp.canonical_json(jsonb);
