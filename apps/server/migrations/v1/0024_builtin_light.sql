INSERT INTO haku_v1.widget_definitions (id, key)
VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', 'haku.light');

INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES (
  '70279dd1-697d-4d90-a96c-ae7ed2921e64',
  'fe349f1d-d2fb-434e-9868-08d7520a7559',
  '1.0.0',
  'e217cebc8fe0e76ea3a72044a005c0889dd1a7cfc44534ea4e6ee9038ee3ced9',
  $widget$
  {
    "formatVersion": 1,
    "key": "haku.light",
    "release": "1.0.0",
    "title": "Light",
    "footprints": [{ "cols": 2, "rows": 2 }],
    "inputs": { "light": "light.power.v1" },
    "settingDefaults": { "label": "Light" },
    "root": {
      "type": "stack",
      "children": [
        { "type": "text", "setting": "label" },
        { "type": "value", "input": "light", "field": "isOn" },
        { "type": "powerControl", "input": "light", "action": "setPower" }
      ]
    }
  }
  $widget$::jsonb
);

UPDATE haku_v1.widget_definitions SET active_version_id = 'fe349f1d-d2fb-434e-9868-08d7520a7559'
WHERE id = '70279dd1-697d-4d90-a96c-ae7ed2921e64';

ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_light_is_active
CHECK (key <> 'haku.light' OR (NOT retired AND active_version_id IS NOT NULL));
