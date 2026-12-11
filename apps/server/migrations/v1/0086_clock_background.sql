-- Clock 3.2.0: a Background setting lets an Owner remove the tile's surface (ADR-032 amendment, bare tiles). It starts on.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.clock
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '3.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '42d1a738-cacc-4358-bfff-532da7c4feba', '3.2.0', '3825817f967c63f1991f90129bd3afecb70583e3fed67786c42ac2c0b3a8bd7c', $widget$
{
  "formatVersion": 2,
  "key": "haku.clock",
  "release": "3.2.0",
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
      "default": "h23"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '42d1a738-cacc-4358-bfff-532da7c4feba' WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';
