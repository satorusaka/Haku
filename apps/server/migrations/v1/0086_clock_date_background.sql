-- Clock 3.2.0 and Date 3.2.0: a Background setting lets an Owner remove the tile's surface (ADR-032 amendment, bare tiles). It starts on.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.clock,haku.date
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '3.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', 'b9408f1f-32ac-4c29-9d77-c643a3d3d0dc', '3.2.0', '3825817f967c63f1991f90129bd3afecb70583e3fed67786c42ac2c0b3a8bd7c', $widget$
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'b9408f1f-32ac-4c29-9d77-c643a3d3d0dc' WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', '3.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', '79bed173-4864-493e-bc2f-5f21186358fe', '3.2.0', '1d7daf2c763cadf9933e7b86a914ff73af0aca155eb3e27204362913643a630f', $widget$
{
  "formatVersion": 2,
  "key": "haku.date",
  "release": "3.2.0",
  "title": "Date",
  "inputs": {},
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Date"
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
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "children": [
              {
                "type": "shape",
                "shape": "circle",
                "fill": "accent"
              },
              {
                "type": "date",
                "style": "weekday"
              }
            ]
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
                "type": "date",
                "style": "day"
              },
              {
                "type": "date",
                "style": "monthYear"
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
        "axis": "horizontal",
        "gap": 3,
        "align": "center",
        "children": [
          {
            "type": "date",
            "style": "day"
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0.5,
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 2,
                "children": [
                  {
                    "type": "shape",
                    "shape": "circle",
                    "fill": "accent"
                  },
                  {
                    "type": "date",
                    "style": "weekday"
                  }
                ]
              },
              {
                "type": "date",
                "style": "monthYear"
              }
            ]
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '79bed173-4864-493e-bc2f-5f21186358fe' WHERE id = '5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31';
