-- Mode 1.2.0: the tile is a segmented control (HAK-142). Published revisions keep the version they were published with;
-- new publications use this one. packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still
-- matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', 'd72a06d5-73df-44a2-b273-99eceb57aa91', '1.2.0', '1f2d78325843140c7faf967c516ece2024839e383583a1000c269b857f2c6035', $widget$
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
        "case": "original"
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'd72a06d5-73df-44a2-b273-99eceb57aa91' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651';
