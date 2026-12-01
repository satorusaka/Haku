-- Built-in Climate widget (HAK-144) for climate.control.v1: the board's 4×2 tile with a power chip and the target stepper,
-- a 2×2 target stepper and a 2×1 target capsule (ADR-032). packages/sdk/test/builtins-migration.test.mjs checks the
-- latest seed of each built-in still matches packages/sdk/builtins.
-- A built-in must stay active, which a new definition can only be once its version exists.
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19', 'haku.climate');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19', 'd2a6f4b8-3c5e-4a7d-8b9f-1e3c5a7b9d20', '1.0.0', '154962a938540bfbebb938cc8d607c3e73f185d66cfb66c22f0c33f06ecd06a4', $widget$
{
  "formatVersion": 2,
  "key": "haku.climate",
  "release": "1.0.0",
  "title": "Climate",
  "inputs": {
    "climate": {
      "capability": "climate.control.v1"
    }
  },
  "settingDefaults": {
    "label": "Living Room"
  },
  "layouts": [
    {
      "footprint": "4x2",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 0,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "children": [
              {
                "type": "toggle",
                "presentation": "chip",
                "icon": {
                  "name": "power"
                },
                "input": "climate",
                "action": "setPower",
                "value": {
                  "bind": "climate.isOn"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "children": [
                  {
                    "type": "text",
                    "role": "title",
                    "lines": 1,
                    "text": {
                      "bind": "setting.label"
                    }
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 1,
                    "children": [
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "not",
                          "arg": {
                            "bind": "climate.isOn"
                          }
                        },
                        "lines": 1,
                        "text": "Off"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "climate.action"
                                },
                                "heating"
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Heating"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "climate.action"
                                },
                                "cooling"
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Cooling"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "climate.action"
                                },
                                "drying"
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Drying"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "climate.action"
                                },
                                "fan"
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Fan"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "climate.action"
                                },
                                "idle"
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Idle"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "climate.action"
                                },
                                "preheating"
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Preheating"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "climate.action"
                                },
                                "defrosting"
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Defrosting"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "bind": "climate.action"
                              }
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "On"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "bind": "climate.current"
                        },
                        "lines": 1,
                        "text": "· now"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "bind": "climate.current"
                        },
                        "lines": 1,
                        "text": {
                          "op": "format",
                          "value": {
                            "bind": "climate.current"
                          },
                          "style": "number",
                          "digits": 1,
                          "unit": "°"
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "stepper",
            "axis": "vertical",
            "unit": "°",
            "limits": {
              "min": {
                "bind": "climate.min"
              },
              "max": {
                "bind": "climate.max"
              },
              "step": {
                "bind": "climate.step"
              }
            },
            "content": [
              {
                "type": "text",
                "role": "caption",
                "text": "Target"
              }
            ],
            "input": "climate",
            "action": "setTarget",
            "value": {
              "bind": "climate.target"
            },
            "min": -100,
            "max": 200,
            "step": 0.5
          }
        ]
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "stepper",
        "axis": "vertical",
        "unit": "°",
        "limits": {
          "min": {
            "bind": "climate.min"
          },
          "max": {
            "bind": "climate.max"
          },
          "step": {
            "bind": "climate.step"
          }
        },
        "content": [
          {
            "type": "text",
            "role": "title",
            "lines": 1,
            "text": {
              "bind": "setting.label"
            }
          }
        ],
        "input": "climate",
        "action": "setTarget",
        "value": {
          "bind": "climate.target"
        },
        "min": -100,
        "max": 200,
        "step": 0.5
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "stepper",
        "axis": "horizontal",
        "unit": "°",
        "limits": {
          "min": {
            "bind": "climate.min"
          },
          "max": {
            "bind": "climate.max"
          },
          "step": {
            "bind": "climate.step"
          }
        },
        "input": "climate",
        "action": "setTarget",
        "value": {
          "bind": "climate.target"
        },
        "min": -100,
        "max": 200,
        "step": 0.5
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'd2a6f4b8-3c5e-4a7d-8b9f-1e3c5a7b9d20' WHERE id = 'c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19';

ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
