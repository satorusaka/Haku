-- Built-ins from the clean-up pass: a new release of each built-in that changed. Published revisions keep the version
-- they were published with; new placements use these. packages/sdk/test/builtins-migration.test.mjs checks the latest
-- seed of each built-in still matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', '3.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', '0c51a7e2-4b8d-4f1a-9c3e-7d2b5f8a1e61', '3.1.0', '8eb0981e26f2b7983f328267a0884b2eed78f53962c6803b5ece5b176b8e54f9', $widget$
{
  "formatVersion": 2,
  "key": "haku.light",
  "release": "3.1.0",
  "title": "Light",
  "inputs": {
    "light": {
      "capability": "light.power.v1"
    }
  },
  "settingDefaults": {
    "label": "Light",
    "showLevelMeter": true
  },
  "layouts": [
    {
      "footprint": "1x1",
      "root": {
        "type": "toggle",
        "content": [
          {
            "type": "icon",
            "icon": {
              "name": "bulb"
            }
          }
        ],
        "input": "light",
        "action": "setPower",
        "value": {
          "bind": "light.isOn"
        }
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "toggle",
        "content": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "children": [
              {
                "type": "icon",
                "icon": {
                  "name": "bulb"
                }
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
                    "type": "text",
                    "role": "label",
                    "when": {
                      "bind": "status"
                    },
                    "text": {
                      "bind": "status"
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "op": "not",
                          "arg": {
                            "bind": "status"
                          }
                        },
                        {
                          "bind": "light.isOn"
                        }
                      ]
                    },
                    "text": "On"
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "op": "not",
                          "arg": {
                            "bind": "status"
                          }
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "light.isOn"
                          }
                        }
                      ]
                    },
                    "text": "Off"
                  }
                ]
              }
            ]
          }
        ],
        "input": "light",
        "action": "setPower",
        "value": {
          "bind": "light.isOn"
        }
      }
    },
    {
      "footprint": "1x2",
      "root": {
        "type": "slider",
        "axis": "vertical",
        "content": [
          {
            "type": "icon",
            "icon": {
              "name": "bulb"
            }
          },
          {
            "type": "value",
            "role": "title",
            "transition": "numberRoll",
            "when": {
              "bind": "light.level"
            },
            "value": {
              "op": "format",
              "value": {
                "bind": "light.level"
              },
              "style": "number"
            }
          },
          {
            "type": "value",
            "role": "title",
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "bind": "light.level"
              }
            },
            "value": "Off"
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "light.isOn"
          }
        },
        "input": "light",
        "action": "setLevel",
        "value": {
          "bind": "light.level"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "slider",
        "axis": "vertical",
        "content": [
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
                "type": "text",
                "role": "label",
                "when": {
                  "bind": "status"
                },
                "text": {
                  "bind": "status"
                }
              }
            ]
          },
          {
            "type": "value",
            "transition": "numberRoll",
            "when": {
              "bind": "light.level"
            },
            "value": {
              "op": "default",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "light.level"
                  },
                  "style": "percent"
                },
                "Off"
              ]
            }
          },
          {
            "type": "value",
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "bind": "light.level"
              }
            },
            "value": "Off"
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "light.isOn"
          }
        },
        "input": "light",
        "action": "setLevel",
        "value": {
          "bind": "light.level"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    },
    {
      "footprint": "4x1",
      "root": {
        "type": "slider",
        "axis": "horizontal",
        "content": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "children": [
              {
                "type": "icon",
                "icon": {
                  "name": "bulb"
                }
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
                    "type": "text",
                    "role": "label",
                    "when": {
                      "bind": "status"
                    },
                    "text": {
                      "bind": "status"
                    }
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "value",
                "transition": "numberRoll",
                "when": {
                  "bind": "light.level"
                },
                "role": "title",
                "value": {
                  "op": "default",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "light.level"
                      },
                      "style": "percent"
                    },
                    "Off"
                  ]
                }
              },
              {
                "type": "value",
                "color": "secondary",
                "when": {
                  "op": "not",
                  "arg": {
                    "bind": "light.level"
                  }
                },
                "value": "Off"
              }
            ]
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "light.isOn"
          }
        },
        "input": "light",
        "action": "setLevel",
        "value": {
          "bind": "light.level"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    },
    {
      "footprint": "4x2",
      "root": {
        "type": "slider",
        "axis": "horizontal",
        "content": [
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
                "type": "text",
                "role": "label",
                "when": {
                  "bind": "status"
                },
                "text": {
                  "bind": "status"
                }
              }
            ]
          },
          {
            "type": "value",
            "transition": "numberRoll",
            "when": {
              "bind": "light.level"
            },
            "value": {
              "op": "default",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "light.level"
                  },
                  "style": "percent"
                },
                "Off"
              ]
            }
          },
          {
            "type": "value",
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "bind": "light.level"
              }
            },
            "value": "Off"
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "light.isOn"
          }
        },
        "input": "light",
        "action": "setLevel",
        "value": {
          "bind": "light.level"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '0c51a7e2-4b8d-4f1a-9c3e-7d2b5f8a1e61' WHERE id = '70279dd1-697d-4d90-a96c-ae7ed2921e64';
