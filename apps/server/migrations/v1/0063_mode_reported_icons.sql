-- Mode 1.4.0: option icons and names come from the device's report, not from Mode (ADR-036, HAK-153). Published
-- revisions keep the version they were published with; new publications use this one.
-- packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', '1.4.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', '065f9c8c-918d-4795-91a4-3c1444c8148e', '1.4.0', '32dc12d1425e30c6e77ee7f961cb1e3504f7aff491bd62dd017b1f3b806d4dc7', $widget$
{
  "formatVersion": 2,
  "key": "haku.mode",
  "release": "1.4.0",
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
        "iconSetting": "icons",
        "show": "both"
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '065f9c8c-918d-4795-91a4-3c1444c8148e' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651';
