-- Mode 1.2.0: the tile is a segmented control (HAK-142). Published revisions keep the version they were published with;
-- new publications use this one. packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still
-- matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', 'b4479d9a-8888-4e99-8720-7fde69d9b613', '1.2.0', '2454e9dc2b907c0d3f2c0f7437e4e868954ba1c5f99723f9341a86d9b74c5c14', $widget$
{
  "formatVersion": 2,
  "key": "haku.mode",
  "release": "1.2.0",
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'b4479d9a-8888-4e99-8720-7fde69d9b613' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651';
