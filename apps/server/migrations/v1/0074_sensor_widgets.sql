-- HAK-168. Add the Status widget and seed Readout 1.2.0 for Home Assistant sensors.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.readout,haku.status --new haku.status
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661', 'e53e4ca9-61e0-4cd2-927e-b21c1ae6e78f', '1.2.0', 'c634c0958fe71b5895df115bf89fffa256246e5b0622c2b80208b4f7c097c0c5', $widget$
{
  "formatVersion": 2,
  "key": "haku.readout",
  "release": "1.2.0",
  "title": "Readout",
  "inputs": {
    "sensor": {
      "capability": "sensor.number.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Readout"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "gauge"
    },
    "digits": {
      "kind": "choice",
      "label": "Decimals",
      "choices": [
        {
          "value": "auto",
          "label": "Auto"
        },
        {
          "value": "0",
          "label": "0"
        },
        {
          "value": "1",
          "label": "1"
        },
        {
          "value": "2",
          "label": "2"
        }
      ],
      "default": "auto"
    }
  },
  "layouts": [
    {
      "footprint": "1x1",
      "padding": 2,
      "root": {
        "type": "stack",
        "axis": "vertical",
        "align": "center",
        "justify": "center",
        "children": [
          {
            "type": "value",
            "unit": {
              "bind": "sensor.unit"
            },
            "transition": "numberRoll",
            "value": {
              "op": "default",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "sensor.value"
                  },
                  "style": "number",
                  "digits": {
                    "op": "default",
                    "args": [
                      {
                        "op": "match",
                        "value": {
                          "bind": "setting.digits"
                        },
                        "cases": {
                          "0": 0,
                          "1": 1,
                          "2": 2
                        }
                      },
                      {
                        "op": "default",
                        "args": [
                          {
                            "bind": "sensor.digits"
                          },
                          1
                        ]
                      }
                    ]
                  }
                },
                "—"
              ]
            }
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
            "type": "stack",
            "axis": "horizontal",
            "children": [
              {
                "type": "text",
                "role": "caption",
                "text": {
                  "bind": "setting.label"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "icon",
                "size": "small",
                "icon": {
                  "setting": "icon"
                }
              }
            ]
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "align": "end",
            "children": [
              {
                "type": "value",
                "transition": "numberRoll",
                "unit": {
                  "bind": "sensor.unit"
                },
                "value": {
                  "op": "default",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "sensor.value"
                      },
                      "style": "number",
                      "digits": {
                        "op": "default",
                        "args": [
                          {
                            "op": "match",
                            "value": {
                              "bind": "setting.digits"
                            },
                            "cases": {
                              "0": 0,
                              "1": 1,
                              "2": 2
                            }
                          },
                          {
                            "op": "default",
                            "args": [
                              {
                                "bind": "sensor.digits"
                              },
                              1
                            ]
                          }
                        ]
                      }
                    },
                    "—"
                  ]
                }
              },
              {
                "type": "spacer"
              }
            ]
          }
        ]
      }
    },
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
            "children": [
              {
                "type": "text",
                "role": "caption",
                "lines": 2,
                "text": {
                  "bind": "setting.label"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "icon",
                "size": "small",
                "icon": {
                  "setting": "icon"
                }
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
                "type": "value",
                "transition": "numberRoll",
                "unit": {
                  "bind": "sensor.unit"
                },
                "value": {
                  "op": "default",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "sensor.value"
                      },
                      "style": "number",
                      "digits": {
                        "op": "default",
                        "args": [
                          {
                            "op": "match",
                            "value": {
                              "bind": "setting.digits"
                            },
                            "cases": {
                              "0": 0,
                              "1": 1,
                              "2": 2
                            }
                          },
                          {
                            "op": "default",
                            "args": [
                              {
                                "bind": "sensor.digits"
                              },
                              1
                            ]
                          }
                        ]
                      }
                    },
                    "—"
                  ]
                }
              }
            ]
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'e53e4ca9-61e0-4cd2-927e-b21c1ae6e78f' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661';
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('ed58c662-09df-46e2-8b07-b24659644a6c', 'haku.status');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('ed58c662-09df-46e2-8b07-b24659644a6c', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('ed58c662-09df-46e2-8b07-b24659644a6c', '9539e052-c3c5-4164-bc4a-0b17a44ea59b', '1.0.0', '295ccad0baf932ba4dcc545722f7b41d470f4dbfe86abfc41b3a58b5680264e1', $widget$
{
  "formatVersion": 2,
  "key": "haku.status",
  "release": "1.0.0",
  "title": "Status",
  "inputs": {
    "sensor": {
      "capability": "sensor.state.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Status"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "activity"
    }
  },
  "container": {
    "lit": {
      "bind": "sensor.active"
    }
  },
  "layouts": [
    {
      "footprint": "1x1",
      "padding": 2,
      "root": {
        "type": "stack",
        "axis": "vertical",
        "align": "center",
        "justify": "center",
        "children": [
          {
            "type": "icon",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "bind": "sensor.active"
                    },
                    null
                  ]
                },
                {
                  "op": "not",
                  "arg": {
                    "bind": "sensor.label"
                  }
                }
              ]
            },
            "label": {
              "bind": "sensor.label"
            },
            "icon": {
              "setting": "icon"
            }
          },
          {
            "type": "text",
            "role": "label",
            "color": "primary",
            "lines": 3,
            "when": {
              "op": "and",
              "args": [
                {
                  "op": "not",
                  "arg": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "ne",
                        "args": [
                          {
                            "bind": "sensor.active"
                          },
                          null
                        ]
                      },
                      {
                        "op": "not",
                        "arg": {
                          "bind": "sensor.label"
                        }
                      }
                    ]
                  }
                },
                {
                  "bind": "sensor.label"
                }
              ]
            },
            "text": {
              "op": "default",
              "args": [
                {
                  "bind": "sensor.label"
                },
                "—"
              ]
            }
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
            "type": "stack",
            "axis": "horizontal",
            "children": [
              {
                "type": "text",
                "role": "caption",
                "text": {
                  "bind": "setting.label"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "icon",
                "size": "small",
                "icon": {
                  "setting": "icon"
                }
              }
            ]
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "align": "end",
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "bind": "sensor.label"
                    },
                    "—"
                  ]
                }
              },
              {
                "type": "spacer"
              }
            ]
          }
        ]
      }
    },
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
            "children": [
              {
                "type": "text",
                "role": "caption",
                "lines": 2,
                "text": {
                  "bind": "setting.label"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "icon",
                "size": "small",
                "icon": {
                  "setting": "icon"
                }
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
                "type": "text",
                "role": "title",
                "lines": 2,
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "bind": "sensor.label"
                    },
                    "—"
                  ]
                }
              }
            ]
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '9539e052-c3c5-4164-bc4a-0b17a44ea59b' WHERE id = 'ed58c662-09df-46e2-8b07-b24659644a6c';
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
