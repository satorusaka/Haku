-- Light 1.1.0 (ADR-024): shows a dimmable light's level and a level meter, which a new setting can hide.
-- Displays move to it when they next publish; existing revisions keep Light 1.0.0.
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', '5d1f0a83-6c2e-4b9d-9e47-0a8c3f1b2d64', '1.1.0', '230eaffe96ff9090d21f613e496175b8baa9803a994493a21549b4ae7c238935', $widget$
{
  "formatVersion": 1,
  "key": "haku.light",
  "release": "1.1.0",
  "title": "Light",
  "footprints": [
    {
      "cols": 2,
      "rows": 2
    }
  ],
  "inputs": {
    "light": "light.power.v1"
  },
  "settingDefaults": {
    "label": "Light",
    "showLevelMeter": true
  },
  "root": {
    "type": "stack",
    "children": [
      {
        "type": "text",
        "setting": "label"
      },
      {
        "type": "value",
        "input": "light",
        "field": "isOn"
      },
      {
        "type": "value",
        "input": "light",
        "field": "level"
      },
      {
        "type": "powerControl",
        "input": "light",
        "action": "setPower"
      }
    ]
  }
}
$widget$::jsonb);

UPDATE haku_v1.widget_definitions SET active_version_id = '5d1f0a83-6c2e-4b9d-9e47-0a8c3f1b2d64'
WHERE id = '70279dd1-697d-4d90-a96c-ae7ed2921e64';
