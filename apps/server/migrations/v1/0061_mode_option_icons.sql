-- Mode 1.3.0: the Owner may pick an icon for each option the device reports (HAK-151). Published revisions keep the
-- version they were published with; new publications use this one. packages/sdk/test/builtins-migration.test.mjs checks
-- the latest seed of each built-in still matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', '1.3.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', '1a4365b4-ceab-4406-9f8b-2ed09b1a5a88', '1.3.0', '5a298a9d22970a9a9c0c1bebb232783db930c23fbf0f6f6cfa6089b0e1c43e89', $widget$
{
  "formatVersion": 2,
  "key": "haku.mode",
  "release": "1.3.0",
  "title": "Mode",
  "inputs": {
    "control": {
      "capability": "control.mode.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Mode"
    },
    "options": {
      "kind": "list",
      "label": "Options",
      "of": {
        "choices": {
          "from": {
            "input": "control",
            "field": "modes"
          }
        }
      },
      "max": 5,
      "default": null
    },
    "icons": {
      "kind": "optionIcons",
      "label": "Icons",
      "of": {
        "choices": {
          "from": {
            "input": "control",
            "field": "modes"
          }
        }
      },
      "default": {}
    }
  },
  "layouts": [
    {
      "footprint": "4x1",
      "root": {
        "type": "segmented",
        "input": "control",
        "action": "setMode",
        "value": {
          "bind": "control.mode"
        },
        "options": {
          "op": "default",
          "args": [
            {
              "bind": "setting.options"
            },
            {
              "bind": "control.modes"
            }
          ]
        },
        "limit": 5,
        "where": {
          "op": "includes",
          "list": {
            "bind": "control.modes"
          },
          "value": {
            "bind": "item"
          }
        },
        "case": "original",
        "icons": {
          "auto": "climate-auto",
          "cool": "snow",
          "heat": "fire",
          "heat_cool": "heat-cool",
          "dry": "droplet",
          "fan": "fan",
          "fan_only": "fan",
          "off": "power",
          "eco": "leaf",
          "sleep": "moon"
        },
        "iconSetting": "icons",
        "labels": {
          "fan_only": "Fan",
          "heat_cool": "Heat/Cool"
        },
        "show": "both"
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '1a4365b4-ceab-4406-9f8b-2ed09b1a5a88' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651';
