-- Clock 2.1.0 adds a Full Page layout, the screen saver's default widget (ADR-030, HAK-127). Published
-- revisions keep the version they were published with; new placements and the screen saver use 2.1.0.
-- packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '2.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '7b2e4c19-5a3d-4f8e-9c1b-3d6a8e2f4b57', '2.1.0', '7939768e47e511ff5262d10541af3eddd5f3dc26fd69a69b62e0fa49f0cbb785', $widget$
{
  "formatVersion": 2,
  "key": "haku.clock",
  "release": "2.1.0",
  "title": "Clock",
  "inputs": {},
  "settingDefaults": {
    "label": "Clock",
    "hourCycle": "h23"
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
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
    },
    {
      "footprint": "4x2",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 3,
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
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "time",
        "hourCycle": {
          "bind": "setting.hourCycle"
        }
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '7b2e4c19-5a3d-4f8e-9c1b-3d6a8e2f4b57' WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';
