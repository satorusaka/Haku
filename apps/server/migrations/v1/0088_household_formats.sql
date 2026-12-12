-- Household formats (ADR-040): the household's language, Time format and Units, which every display and Studio preview
-- follows, and a household time zone that no longer needs a location. Every default keeps what displays did before.
ALTER TABLE haku_v1.household_settings DROP CONSTRAINT household_settings_check;
ALTER TABLE haku_v1.household_settings ADD CONSTRAINT household_location_complete
  CHECK ((location_label IS NULL) = (latitude IS NULL) AND (latitude IS NULL) = (longitude IS NULL)
    AND (location_label IS NULL OR time_zone IS NOT NULL));
ALTER TABLE haku_v1.household_settings
  ADD COLUMN locale text CHECK (char_length(locale) BETWEEN 2 AND 35),
  ADD COLUMN hour_cycle text NOT NULL DEFAULT 'auto' CHECK (hour_cycle IN ('auto', 'h23', 'h12')),
  ADD COLUMN units text NOT NULL DEFAULT 'auto' CHECK (units IN ('auto', 'metric', 'imperial'));

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (locale, hour_cycle, units) ON haku_v1.household_settings TO %I', serving_role);
END
$grant$;

-- Clock 3.3.0 (3.2.0 plus the bare-tiles background) follows the household's Time format by default (hourCycle auto).
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.clock
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '3.3.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '95464f57-40d5-4543-ba01-676c4ef9c45a', '3.3.0', '8546340d2e514daf5f13748021fd8929b83f267019a663f3f00dd40511b28c23', $widget$
{
  "formatVersion": 2,
  "key": "haku.clock",
  "release": "3.3.0",
  "title": "Clock",
  "inputs": {},
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Clock"
    },
    "caption": {
      "kind": "text",
      "label": "Caption",
      "default": ""
    },
    "hourCycle": {
      "kind": "hourCycle",
      "label": "Clock",
      "default": "auto"
    },
    "background": {
      "kind": "background",
      "label": "Background",
      "default": true
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 0,
        "children": [
          {
            "type": "text",
            "role": "caption",
            "when": {
              "bind": "setting.caption"
            },
            "text": {
              "bind": "setting.caption"
            }
          },
          {
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 1.5,
            "children": [
              {
                "type": "time",
                "hourCycle": {
                  "bind": "setting.hourCycle"
                }
              },
              {
                "type": "date",
                "style": "long"
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 0,
        "children": [
          {
            "type": "text",
            "role": "caption",
            "when": {
              "bind": "setting.caption"
            },
            "text": {
              "bind": "setting.caption"
            }
          },
          {
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "align": "end",
            "children": [
              {
                "type": "time",
                "hourCycle": {
                  "bind": "setting.hourCycle"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "date",
                "style": "long"
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 1,
        "justify": "center",
        "children": [
          {
            "type": "text",
            "role": "caption",
            "when": {
              "bind": "setting.caption"
            },
            "text": {
              "bind": "setting.caption"
            }
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "align": "end",
            "children": [
              {
                "type": "time",
                "hourCycle": {
                  "bind": "setting.hourCycle"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "date",
                "role": "label",
                "style": "short"
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "full",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "align": "center",
        "justify": "center",
        "gap": 2,
        "children": [
          {
            "type": "time",
            "hourCycle": {
              "bind": "setting.hourCycle"
            }
          },
          {
            "type": "date",
            "style": "long"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '95464f57-40d5-4543-ba01-676c4ef9c45a' WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';

-- Clocks on the old default, 24-hour, follow the household instead; a Clock set to 12-hour keeps it. Drafts, published
-- revisions and screen savers change alike, and published Clocks pin 3.3.0, so displays follow without republishing.
CREATE FUNCTION pg_temp.clock_follows(document jsonb) RETURNS jsonb LANGUAGE sql AS $fn$
  SELECT CASE WHEN jsonb_typeof(document -> 'pages') <> 'array' THEN document ELSE jsonb_set(document, '{pages}', COALESCE((
    SELECT jsonb_agg(CASE WHEN jsonb_typeof(page -> 'widgets') <> 'array' THEN page ELSE jsonb_set(page, '{widgets}', COALESCE((
      SELECT jsonb_agg(CASE WHEN widget ->> 'definitionId' = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11' AND widget #>> '{settings,hourCycle}' = 'h23'
        THEN jsonb_set(widget, '{settings,hourCycle}', '"auto"') ELSE widget END ORDER BY widget_index)
      FROM jsonb_array_elements(page -> 'widgets') WITH ORDINALITY AS widgets(widget, widget_index)), '[]'::jsonb)) END ORDER BY page_index)
    FROM jsonb_array_elements(document -> 'pages') WITH ORDINALITY AS pages(page, page_index)), '[]'::jsonb)) END
$fn$;

UPDATE haku_v1.display_drafts SET document = pg_temp.clock_follows(document), version = version + 1
  WHERE document::text LIKE '%3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11%' AND pg_temp.clock_follows(document) <> document;
UPDATE haku_v1.display_revisions SET document = pg_temp.clock_follows(document)
  WHERE document::text LIKE '%3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11%' AND pg_temp.clock_follows(document) <> document;
UPDATE haku_v1.display_revision_widgets
  SET version_id = (SELECT active_version_id FROM haku_v1.widget_definitions WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11')
  WHERE definition_id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';
UPDATE haku_v1.display_settings
  SET settings = jsonb_set(settings, '{screenSaver,widget,settings,hourCycle}', '"auto"'), version = version + 1
  WHERE settings #>> '{screenSaver,widget,definitionId}' = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11'
    AND settings #>> '{screenSaver,widget,settings,hourCycle}' = 'h23';
