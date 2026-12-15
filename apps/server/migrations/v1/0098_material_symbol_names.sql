-- Widgets name icons by their Material Symbols Rounded names (ADR-037, amended 16 December 2026; HAK-298): `lightbulb`, not
-- `bulb`. Every built-in that draws an icon gets a minor release with the new names, and published displays move to it, since
-- only the icon names change. Owner-picked icons saved under the old names are not renamed: the widget draws its default
-- icon until the Owner picks again.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.button,haku.climate,haku.cover,haku.daily,haku.fan,haku.forecast,haku.garage,haku.hourly,haku.icon-switch,haku.lamp,haku.light,haku.media,haku.readout,haku.slider,haku.status,haku.switch,haku.warmth,haku.weather
-- Resource icons an integration suggests use the same snake_case names. Adapters report them again on their next catalog.
ALTER TABLE haku_v1.resources DROP CONSTRAINT resources_icon_check;
UPDATE haku_v1.resources SET icon = replace(icon, '-', '_') WHERE icon LIKE '%-%';
ALTER TABLE haku_v1.resources ADD CONSTRAINT resources_icon_check
  CHECK (icon ~ '^[a-z0-9]+(?:_[a-z0-9]+)*$' AND octet_length(icon) <= 64);
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641', 'cc6b1814-b477-41a0-aecc-c3ea53b15f67', '1.2.0', '2dc7c7ab38282b0ef2a89985665912c8288223ce4ba3cff36183b457782c8471', $widget$
{
  "formatVersion": 2,
  "key": "haku.button",
  "release": "1.2.0",
  "title": "Button",
  "inputs": {
    "control": {
      "capability": "control.press.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Button"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "play_arrow"
    }
  },
  "layouts": [
    {
      "footprint": "1x1",
      "root": {
        "type": "button",
        "label": {
          "bind": "setting.label"
        },
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
            }
          }
        ],
        "input": "control",
        "action": "press"
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "button",
        "label": {
          "bind": "setting.label"
        },
        "content": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "children": [
              {
                "type": "icon",
                "icon": {
                  "setting": "icon"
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
                    "lines": 2,
                    "text": {
                      "bind": "setting.label"
                    }
                  }
                ]
              }
            ]
          }
        ],
        "contentLayout": "named",
        "input": "control",
        "action": "press"
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "button",
        "label": {
          "bind": "setting.label"
        },
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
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
                "lines": 2,
                "text": {
                  "bind": "setting.label"
                }
              }
            ]
          }
        ],
        "input": "control",
        "action": "press"
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'cc6b1814-b477-41a0-aecc-c3ea53b15f67' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19', '1.5.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19', '61c26a64-c23c-4f00-a1b0-66319ffcb2e7', '1.5.0', 'eadd8072df4c41700f02abfea03002bba60abcf165b8c06dc2820ff55c6c4429', $widget$
{
  "formatVersion": 2,
  "key": "haku.climate",
  "release": "1.5.0",
  "title": "Climate",
  "inputs": {
    "climate": {
      "capability": "climate.control.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Living Room"
    },
    "modes": {
      "kind": "list",
      "label": "Modes",
      "of": {
        "choices": [
          {
            "value": "auto",
            "label": "Auto",
            "icon": "thermostat_auto"
          },
          {
            "value": "heat",
            "label": "Heat",
            "icon": "local_fire_department"
          },
          {
            "value": "cool",
            "label": "Cool",
            "icon": "ac_unit"
          },
          {
            "value": "heat_cool",
            "label": "Heat/Cool",
            "icon": "swap_vert"
          },
          {
            "value": "dry",
            "label": "Dry",
            "icon": "water_drop"
          },
          {
            "value": "fan_only",
            "label": "Fan",
            "icon": "mode_fan"
          }
        ]
      },
      "max": 4,
      "offeredBy": {
        "input": "climate",
        "field": "modes"
      },
      "default": [
        "auto",
        "heat",
        "fan_only",
        "cool"
      ]
    },
    "modeIcons": {
      "kind": "optionIcons",
      "label": "Mode icons",
      "of": {
        "choices": {
          "from": {
            "input": "climate",
            "field": "modes"
          }
        }
      },
      "default": {}
    },
    "fanIcons": {
      "kind": "optionIcons",
      "label": "Fan icons",
      "of": {
        "choices": {
          "from": {
            "input": "climate",
            "field": "fanModes"
          }
        }
      },
      "default": {}
    },
    "swingIcons": {
      "kind": "optionIcons",
      "label": "Swing up/down icons",
      "of": {
        "choices": {
          "from": {
            "input": "climate",
            "field": "swingModes"
          }
        }
      },
      "default": {}
    },
    "swingHorizontalIcons": {
      "kind": "optionIcons",
      "label": "Swing left/right icons",
      "of": {
        "choices": {
          "from": {
            "input": "climate",
            "field": "swingHorizontalModes"
          }
        }
      },
      "default": {}
    }
  },
  "layouts": [
    {
      "footprint": "4x4",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 0,
        "children": [
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 3.5,
                "children": [
                  {
                    "type": "toggle",
                    "presentation": "chip",
                    "icon": {
                      "name": "power_settings_new"
                    },
                    "input": "climate",
                    "action": "setPower",
                    "value": {
                      "bind": "climate.isOn"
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
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 1,
                        "children": [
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
                                  "op": "not",
                                  "arg": {
                                    "bind": "climate.isOn"
                                  }
                                }
                              ]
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
                                  "op": "not",
                                  "arg": {
                                    "bind": "status"
                                  }
                                },
                                {
                                  "bind": "climate.isOn"
                                }
                              ]
                            },
                            "lines": 1,
                            "text": {
                              "op": "default",
                              "args": [
                                {
                                  "op": "match",
                                  "value": {
                                    "bind": "climate.mode"
                                  },
                                  "cases": {
                                    "heat": "Heating",
                                    "cool": "Cooling",
                                    "heat_cool": "Heat/Cool",
                                    "auto": "Auto",
                                    "dry": "Drying",
                                    "fan_only": "Fan"
                                  }
                                },
                                "On"
                              ]
                            }
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "spacer"
                  },
                  {
                    "type": "more"
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 4,
                "children": [
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "children": [
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "climate.current"
                            },
                            null
                          ]
                        },
                        "lines": 1,
                        "text": "Current"
                      },
                      {
                        "type": "value",
                        "role": "title",
                        "weight": "medium",
                        "when": {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "climate.current"
                            },
                            null
                          ]
                        },
                        "value": {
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
                  },
                  {
                    "type": "spacer"
                  },
                  {
                    "type": "shape",
                    "shape": "rule",
                    "fill": "fill"
                  },
                  {
                    "type": "repeat",
                    "axis": "horizontal",
                    "gap": 1,
                    "where": {
                      "op": "includes",
                      "list": {
                        "bind": "climate.modes"
                      },
                      "value": {
                        "bind": "item"
                      }
                    },
                    "items": {
                      "bind": "setting.modes"
                    },
                    "limit": 4,
                    "template": {
                      "type": "stack",
                      "axis": "horizontal",
                      "gap": 0,
                      "children": [
                        {
                          "type": "button",
                          "presentation": "chip",
                          "icon": {
                            "item": "icon",
                            "setting": "modeIcons"
                          },
                          "label": {
                            "bind": "item.label"
                          },
                          "args": {
                            "mode": {
                              "bind": "item"
                            }
                          },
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
                                    "bind": "climate.mode"
                                  },
                                  {
                                    "bind": "item"
                                  }
                                ]
                              }
                            ]
                          },
                          "accent": true,
                          "input": "climate",
                          "action": "setMode"
                        },
                        {
                          "type": "button",
                          "presentation": "chip",
                          "icon": {
                            "item": "icon",
                            "setting": "modeIcons"
                          },
                          "label": {
                            "bind": "item.label"
                          },
                          "args": {
                            "mode": {
                              "bind": "item"
                            }
                          },
                          "when": {
                            "op": "not",
                            "arg": {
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
                                      "bind": "climate.mode"
                                    },
                                    {
                                      "bind": "item"
                                    }
                                  ]
                                }
                              ]
                            }
                          },
                          "input": "climate",
                          "action": "setMode"
                        }
                      ]
                    }
                  }
                ]
              }
            ]
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 0,
            "align": "stretch",
            "children": [
              {
                "type": "stepper",
                "presentation": "split",
                "caption": "Fan mode",
                "controls": "leading",
                "when": {
                  "bind": "climate.fanModes.0"
                },
                "labels": {
                  "medium": "Mid"
                },
                "input": "climate",
                "action": "setFanMode",
                "value": {
                  "bind": "climate.fanMode"
                },
                "options": {
                  "bind": "climate.fanModes"
                }
              },
              {
                "type": "spacer",
                "when": {
                  "op": "not",
                  "arg": {
                    "bind": "climate.fanModes.0"
                  }
                }
              },
              {
                "type": "stepper",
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
                "presentation": "split",
                "caption": "Target",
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
        ]
      }
    },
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
                "type": "stack",
                "axis": "horizontal",
                "gap": 0,
                "children": [
                  {
                    "type": "toggle",
                    "presentation": "chip",
                    "icon": {
                      "name": "power_settings_new"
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
                    "type": "more"
                  }
                ]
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
                    "lines": 2,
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
                              "op": "not",
                              "arg": {
                                "bind": "climate.isOn"
                              }
                            }
                          ]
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
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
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
                                      "bind": "climate.mode"
                                    },
                                    "heat"
                                  ]
                                }
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Heat"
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
                                      "bind": "climate.mode"
                                    },
                                    "cool"
                                  ]
                                }
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Cool"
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
                                      "bind": "climate.mode"
                                    },
                                    "heat_cool"
                                  ]
                                }
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Heat/Cool"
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
                                      "bind": "climate.mode"
                                    },
                                    "auto"
                                  ]
                                }
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Auto"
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
                                      "bind": "climate.mode"
                                    },
                                    "dry"
                                  ]
                                }
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "Dry"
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
                                      "bind": "climate.mode"
                                    },
                                    "fan_only"
                                  ]
                                }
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
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "climate.isOn"
                                },
                                {
                                  "op": "or",
                                  "args": [
                                    {
                                      "op": "not",
                                      "arg": {
                                        "bind": "climate.mode"
                                      }
                                    },
                                    {
                                      "op": "compare",
                                      "cmp": "eq",
                                      "args": [
                                        {
                                          "bind": "climate.mode"
                                        },
                                        "off"
                                      ]
                                    }
                                  ]
                                }
                              ]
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
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
                              "op": "compare",
                              "cmp": "ne",
                              "args": [
                                {
                                  "bind": "climate.current"
                                },
                                null
                              ]
                            }
                          ]
                        },
                        "lines": 1,
                        "text": "· now"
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
                              "op": "compare",
                              "cmp": "ne",
                              "args": [
                                {
                                  "bind": "climate.current"
                                },
                                null
                              ]
                            }
                          ]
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
            "presentation": "split",
            "caption": "Target",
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
        "type": "stack",
        "axis": "vertical",
        "gap": 0,
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 0,
            "children": [
              {
                "type": "toggle",
                "presentation": "chip",
                "icon": {
                  "name": "power_settings_new"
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
                "type": "more"
              }
            ]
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
                "lines": 2,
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
                          "op": "not",
                          "arg": {
                            "bind": "climate.isOn"
                          }
                        }
                      ]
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
                          "op": "not",
                          "arg": {
                            "bind": "status"
                          }
                        },
                        {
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
                                  "bind": "climate.mode"
                                },
                                "heat"
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Heat"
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
                                  "bind": "climate.mode"
                                },
                                "cool"
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Cool"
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
                                  "bind": "climate.mode"
                                },
                                "heat_cool"
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Heat/Cool"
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
                                  "bind": "climate.mode"
                                },
                                "auto"
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Auto"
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
                                  "bind": "climate.mode"
                                },
                                "dry"
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Dry"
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
                                  "bind": "climate.mode"
                                },
                                "fan_only"
                              ]
                            }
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
                          "op": "not",
                          "arg": {
                            "bind": "status"
                          }
                        },
                        {
                          "op": "and",
                          "args": [
                            {
                              "bind": "climate.isOn"
                            },
                            {
                              "op": "or",
                              "args": [
                                {
                                  "op": "not",
                                  "arg": {
                                    "bind": "climate.mode"
                                  }
                                },
                                {
                                  "op": "compare",
                                  "cmp": "eq",
                                  "args": [
                                    {
                                      "bind": "climate.mode"
                                    },
                                    "off"
                                  ]
                                }
                              ]
                            }
                          ]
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
                      "op": "and",
                      "args": [
                        {
                          "op": "not",
                          "arg": {
                            "bind": "status"
                          }
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "climate.current"
                            },
                            null
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "· now"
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
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "climate.current"
                            },
                            null
                          ]
                        }
                      ]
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
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "toggle",
        "presentation": "chip",
        "contentLayout": "named",
        "content": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "children": [
              {
                "type": "icon",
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
                          "bind": "climate.mode"
                        },
                        "auto"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "thermostat_auto"
                }
              },
              {
                "type": "icon",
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
                          "bind": "climate.mode"
                        },
                        "heat"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "local_fire_department"
                }
              },
              {
                "type": "icon",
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
                          "bind": "climate.mode"
                        },
                        "cool"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "ac_unit"
                }
              },
              {
                "type": "icon",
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
                          "bind": "climate.mode"
                        },
                        "heat_cool"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "swap_vert"
                }
              },
              {
                "type": "icon",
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
                          "bind": "climate.mode"
                        },
                        "dry"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "water_drop"
                }
              },
              {
                "type": "icon",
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
                          "bind": "climate.mode"
                        },
                        "fan_only"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "mode_fan"
                }
              },
              {
                "type": "icon",
                "when": {
                  "op": "not",
                  "arg": {
                    "op": "and",
                    "args": [
                      {
                        "bind": "climate.isOn"
                      },
                      {
                        "op": "or",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "climate.mode"
                              },
                              "auto"
                            ]
                          },
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "climate.mode"
                              },
                              "heat"
                            ]
                          },
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "climate.mode"
                              },
                              "cool"
                            ]
                          },
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "climate.mode"
                              },
                              "heat_cool"
                            ]
                          },
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "climate.mode"
                              },
                              "dry"
                            ]
                          },
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "climate.mode"
                              },
                              "fan_only"
                            ]
                          }
                        ]
                      }
                    ]
                  }
                },
                "icon": {
                  "name": "power_settings_new"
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
                    "lines": 2,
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
                              "op": "not",
                              "arg": {
                                "bind": "climate.isOn"
                              }
                            }
                          ]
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
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
                              "bind": "climate.isOn"
                            }
                          ]
                        },
                        "lines": 1,
                        "text": {
                          "op": "default",
                          "args": [
                            {
                              "op": "match",
                              "value": {
                                "bind": "climate.mode"
                              },
                              "cases": {
                                "heat": "Heating",
                                "cool": "Cooling",
                                "heat_cool": "Heat/Cool",
                                "auto": "Auto",
                                "dry": "Drying",
                                "fan_only": "Fan"
                              }
                            },
                            "On"
                          ]
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          }
        ],
        "input": "climate",
        "action": "setPower",
        "value": {
          "bind": "climate.isOn"
        }
      }
    }
  ],
  "drawer": {
    "sections": [
      {
        "rows": [
          {
            "kind": "toggle",
            "label": "Power",
            "input": "climate",
            "action": "setPower",
            "value": {
              "bind": "climate.isOn"
            }
          },
          {
            "kind": "stepper",
            "label": "Target",
            "input": "climate",
            "action": "setTarget",
            "value": {
              "bind": "climate.target"
            },
            "min": -100,
            "max": 200,
            "step": 0.5,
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
            }
          }
        ]
      },
      {
        "label": "Mode",
        "rows": [
          {
            "kind": "choice",
            "label": "Mode",
            "input": "climate",
            "action": "setMode",
            "value": {
              "bind": "climate.mode"
            },
            "options": {
              "bind": "climate.modes"
            },
            "where": {
              "op": "compare",
              "cmp": "ne",
              "args": [
                {
                  "bind": "item"
                },
                "off"
              ]
            },
            "labels": {
              "auto": "Auto",
              "heat": "Heat",
              "cool": "Cool",
              "heat_cool": "Heat/Cool",
              "dry": "Dry",
              "fan_only": "Fan"
            },
            "icons": {
              "auto": "thermostat_auto",
              "heat": "local_fire_department",
              "cool": "ac_unit",
              "heat_cool": "swap_vert",
              "dry": "water_drop",
              "fan_only": "mode_fan"
            },
            "iconSetting": "modeIcons"
          }
        ]
      },
      {
        "label": "Fan",
        "rows": [
          {
            "kind": "choice",
            "label": "Fan",
            "input": "climate",
            "action": "setFanMode",
            "value": {
              "bind": "climate.fanMode"
            },
            "options": {
              "bind": "climate.fanModes"
            },
            "labels": {
              "medium": "Mid"
            },
            "icons": {
              "auto": "mode_fan",
              "on": "mode_fan",
              "off": "power_settings_new",
              "quiet": "volume_down",
              "low": "speed_2",
              "medium": "speed_3",
              "high": "speed_4",
              "middle": "speed_3",
              "top": "speed_4",
              "focus": "fan_focus",
              "diffuse": "fan_indirect"
            },
            "iconSetting": "fanIcons"
          }
        ]
      },
      {
        "label": "Swing",
        "rows": [
          {
            "kind": "pair",
            "rows": [
              {
                "kind": "choice",
                "label": "Up/down",
                "input": "climate",
                "action": "setSwing",
                "value": {
                  "bind": "climate.swing"
                },
                "options": {
                  "bind": "climate.swingModes"
                },
                "labels": {
                  "off": "Off",
                  "on": "On",
                  "both": "Both",
                  "vertical": "Vertical",
                  "horizontal": "Horizontal",
                  "up_down_auto": "Up/down auto",
                  "highest": "Highest",
                  "middle": "Middle",
                  "normal": "Normal",
                  "lowest": "Lowest",
                  "3d_auto": "3D auto"
                },
                "icons": {
                  "off": "power_settings_new",
                  "on": "swap_vertical_circle",
                  "both": "3d_rotation",
                  "vertical": "swap_vertical_circle",
                  "horizontal": "swap_horizontal_circle",
                  "up_down_auto": "swap_vertical_circle",
                  "highest": "vertical_align_top",
                  "middle": "vertical_align_center",
                  "lowest": "vertical_align_bottom",
                  "3d_auto": "3d_rotation"
                },
                "iconSetting": "swingIcons"
              },
              {
                "kind": "choice",
                "label": "Left/right",
                "input": "climate",
                "action": "setSwingHorizontal",
                "value": {
                  "bind": "climate.swingHorizontal"
                },
                "options": {
                  "bind": "climate.swingHorizontalModes"
                },
                "labels": {
                  "off": "Off",
                  "on": "On",
                  "left_right_auto": "Auto swing",
                  "left_left": "Left–Left",
                  "left_center": "Left–Center",
                  "center_center": "Center–Center",
                  "center_right": "Center–Right",
                  "right_right": "Right–Right",
                  "left_right": "Wide",
                  "right_left": "Spot",
                  "3d_auto": "3D auto"
                },
                "icons": {
                  "off": "power_settings_new",
                  "on": "swap_horizontal_circle",
                  "left_right_auto": "swap_horizontal_circle",
                  "left_left": "arrow_back",
                  "left_center": "south_west",
                  "center_center": "arrow_downward",
                  "center_right": "south_east",
                  "right_right": "arrow_forward",
                  "left_right": "arrows_outward",
                  "right_left": "horizontal_align_center",
                  "3d_auto": "3d_rotation"
                },
                "iconSetting": "swingHorizontalIcons"
              }
            ]
          }
        ]
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '61c26a64-c23c-4f00-a1b0-66319ffcb2e7' WHERE id = 'c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('013229ab-5c08-4049-b3cc-f1e99d8c0e1a', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('013229ab-5c08-4049-b3cc-f1e99d8c0e1a', '2be66d65-d02d-44f5-a812-9517c0a2d663', '1.1.0', '335ba0a8ecd2dd6364a1051f1d4d1ffa652d268ef7db07b6db52f651df19d96a', $widget$
{
  "formatVersion": 2,
  "key": "haku.cover",
  "release": "1.1.0",
  "title": "Cover",
  "inputs": {
    "cover": {
      "capability": "cover.position.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Cover"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "blinds"
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 1,
        "children": [
          {
            "type": "icon",
            "chip": true,
            "icon": {
              "setting": "icon"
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
                "type": "text",
                "role": "label",
                "when": {
                  "bind": "status"
                },
                "lines": 1,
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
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
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            100
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    },
                    "open"
                  ],
                  "separator": " "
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
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "or",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "ne",
                                "args": [
                                  {
                                    "bind": "cover.position"
                                  },
                                  null
                                ]
                              }
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "cover.position"
                                },
                                100
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Open"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
              }
            ]
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop",
                "grow": true
              },
              {
                "type": "button",
                "icon": {
                  "name": "keyboard_arrow_up"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.open"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "opening"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "open",
                "grow": true
              },
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop",
                "grow": true
              },
              {
                "type": "button",
                "icon": {
                  "name": "keyboard_arrow_down"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.close"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "closing"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "close",
                "grow": true
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 3,
        "children": [
          {
            "type": "icon",
            "chip": true,
            "icon": {
              "setting": "icon"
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
                "lines": 1,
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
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
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            100
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    },
                    "open"
                  ],
                  "separator": " "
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
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "or",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "ne",
                                "args": [
                                  {
                                    "bind": "cover.position"
                                  },
                                  null
                                ]
                              }
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "cover.position"
                                },
                                100
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Open"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop"
              },
              {
                "type": "button",
                "icon": {
                  "name": "keyboard_arrow_up"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.open"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "opening"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "open"
              },
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop"
              },
              {
                "type": "button",
                "icon": {
                  "name": "keyboard_arrow_down"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.close"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "closing"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "close"
              }
            ]
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '2be66d65-d02d-44f5-a812-9517c0a2d663' WHERE id = '013229ab-5c08-4049-b3cc-f1e99d8c0e1a';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('f0c5db06-b110-420b-b593-dc15837f1cc4', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('f0c5db06-b110-420b-b593-dc15837f1cc4', 'ac6b01be-e3c1-4a0d-b997-721861cd782b', '1.1.0', '0f451bce279516b5473589679fdd016f040172364418b840cf32a6a1eb58513d', $widget$
{
  "formatVersion": 2,
  "key": "haku.daily",
  "release": "1.1.0",
  "title": "Daily forecast",
  "inputs": {
    "weather": {
      "capability": "weather.forecast.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Daily forecast"
    }
  },
  "palette": {
    "weather": {
      "light": "#59647a",
      "dark": "#59647a"
    }
  },
  "container": {
    "background": {
      "kind": "color",
      "color": {
        "op": "match",
        "value": {
          "bind": "weather.condition"
        },
        "cases": {
          "sunny": "#3f78b0",
          "clear-night": "#3f4177",
          "partly-cloudy": "#4b718b",
          "cloudy": "#646a70",
          "fog": "#646a70",
          "rainy": "#59647a",
          "pouring": "#59647a",
          "lightning": "#574477",
          "lightning-rainy": "#574477",
          "snowy": "#577782",
          "snowy-rainy": "#577782",
          "hail": "#577782",
          "windy": "#3f7773",
          "exceptional": "#914f2f"
        }
      },
      "fallback": {
        "palette": "weather"
      }
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 1,
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 1,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "tabular": true,
                "when": {
                  "bind": "weather.temperature"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.temperature"
                  },
                  "style": "number",
                  "digits": 0,
                  "unit": "°"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "sunny"
                  ]
                },
                "icon": {
                  "name": "sunny"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "clear-night"
                  ]
                },
                "icon": {
                  "name": "bedtime"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "partly-cloudy"
                  ]
                },
                "icon": {
                  "name": "partly_cloudy_day"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "cloudy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "fog"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "cloud"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "exceptional"
                  ]
                },
                "icon": {
                  "name": "warning"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "rainy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "pouring"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "lightning-rainy"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "rainy"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "lightning"
                  ]
                },
                "icon": {
                  "name": "bolt"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "snowy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "snowy-rainy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "hail"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "ac_unit"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "windy"
                  ]
                },
                "icon": {
                  "name": "air"
                },
                "fill": true
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "repeat",
            "gap": 0.5,
            "where": {
              "op": "compare",
              "cmp": "gte",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "item.time"
                  },
                  "style": "dayOffset"
                },
                1
              ]
            },
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "items": {
              "bind": "weather.daily"
            },
            "limit": 4,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 1,
              "children": [
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 0,
                  "grow": true,
                  "children": [
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "start",
                      "children": [
                        {
                          "type": "text",
                          "role": "label",
                          "lines": 1,
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "weekday"
                          }
                        }
                      ]
                    },
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "center",
                      "children": [
                        {
                          "type": "stack",
                          "axis": "horizontal",
                          "gap": 1,
                          "children": [
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "sunny"
                                ]
                              },
                              "icon": {
                                "name": "sunny"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "clear-night"
                                ]
                              },
                              "icon": {
                                "name": "bedtime"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "partly-cloudy"
                                ]
                              },
                              "icon": {
                                "name": "partly_cloudy_day"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "cloudy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "fog"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "cloud"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "exceptional"
                                ]
                              },
                              "icon": {
                                "name": "warning"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "pouring"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "lightning-rainy"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "rainy"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "lightning"
                                ]
                              },
                              "icon": {
                                "name": "bolt"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy-rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "hail"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "ac_unit"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "windy"
                                ]
                              },
                              "icon": {
                                "name": "air"
                              },
                              "fill": true,
                              "size": "medium"
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 2,
                  "grow": true,
                  "justify": "end",
                  "children": [
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "color": "secondary",
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.low"
                        },
                        "style": "number",
                        "digits": 0,
                        "pad": 2
                      }
                    },
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.high"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    }
                  ]
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  }
                ]
              }
            },
            "text": "No daily forecast"
          }
        ]
      }
    },
    {
      "footprint": "4x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 1,
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "children": [
              {
                "type": "text",
                "role": "caption",
                "lines": 1,
                "grow": true,
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "bind": "weather.location"
                    },
                    {
                      "bind": "setting.label"
                    }
                  ]
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "tabular": true,
                "color": "secondary",
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "weather.temperature"
                      },
                      "style": "number",
                      "digits": 0,
                      "unit": "°"
                    },
                    {
                      "op": "match",
                      "value": {
                        "bind": "weather.condition"
                      },
                      "cases": {
                        "sunny": "Sunny",
                        "clear-night": "Clear",
                        "partly-cloudy": "Partly cloudy",
                        "cloudy": "Cloudy",
                        "fog": "Fog",
                        "rainy": "Rain",
                        "pouring": "Pouring",
                        "lightning": "Lightning",
                        "lightning-rainy": "Thunderstorm",
                        "snowy": "Snow",
                        "snowy-rainy": "Sleet",
                        "hail": "Hail",
                        "windy": "Windy",
                        "exceptional": "Unusual weather"
                      }
                    }
                  ],
                  "separator": " · "
                }
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "repeat",
            "axis": "horizontal",
            "gap": 0,
            "justify": "between",
            "where": {
              "op": "compare",
              "cmp": "gte",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "item.time"
                  },
                  "style": "dayOffset"
                },
                1
              ]
            },
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "items": {
              "bind": "weather.daily"
            },
            "limit": 5,
            "template": {
              "type": "stack",
              "axis": "vertical",
              "gap": 1,
              "align": "center",
              "children": [
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.time"
                    },
                    "style": "weekday"
                  }
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "sunny"
                    ]
                  },
                  "icon": {
                    "name": "sunny"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "clear-night"
                    ]
                  },
                  "icon": {
                    "name": "bedtime"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "partly-cloudy"
                    ]
                  },
                  "icon": {
                    "name": "partly_cloudy_day"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "cloudy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "fog"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "cloud"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "exceptional"
                    ]
                  },
                  "icon": {
                    "name": "warning"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "pouring"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "lightning-rainy"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "rainy"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "lightning"
                    ]
                  },
                  "icon": {
                    "name": "bolt"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy-rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "hail"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "ac_unit"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "windy"
                    ]
                  },
                  "icon": {
                    "name": "air"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "text",
                  "role": "label",
                  "lines": 1,
                  "tabular": true,
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.high"
                    },
                    "style": "number",
                    "digits": 0,
                    "unit": "°"
                  }
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.low"
                    },
                    "style": "number",
                    "digits": 0,
                    "unit": "°"
                  }
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  }
                ]
              }
            },
            "text": "No daily forecast"
          }
        ]
      }
    },
    {
      "footprint": "2x4",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3,
        "children": [
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0.5,
            "align": "stretch",
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 1,
                "align": "start",
                "children": [
                  {
                    "type": "text",
                    "role": "caption",
                    "lines": 1,
                    "grow": true,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "weather.location"
                        },
                        {
                          "bind": "setting.label"
                        }
                      ]
                    }
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "sunny"
                      ]
                    },
                    "icon": {
                      "name": "sunny"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "clear-night"
                      ]
                    },
                    "icon": {
                      "name": "bedtime"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "partly-cloudy"
                      ]
                    },
                    "icon": {
                      "name": "partly_cloudy_day"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "cloudy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "fog"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "cloud"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "exceptional"
                      ]
                    },
                    "icon": {
                      "name": "warning"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "rainy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "pouring"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "lightning-rainy"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "rainy"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "lightning"
                      ]
                    },
                    "icon": {
                      "name": "bolt"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "snowy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "snowy-rainy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "hail"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "ac_unit"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "windy"
                      ]
                    },
                    "icon": {
                      "name": "air"
                    },
                    "fill": true
                  }
                ]
              },
              {
                "type": "text",
                "role": "display",
                "lines": 1,
                "tabular": true,
                "when": {
                  "bind": "weather.temperature"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.temperature"
                  },
                  "style": "number",
                  "digits": 0,
                  "unit": "°"
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "bind": "weather.condition"
                },
                "text": {
                  "op": "match",
                  "value": {
                    "bind": "weather.condition"
                  },
                  "cases": {
                    "sunny": "Sunny",
                    "clear-night": "Clear",
                    "partly-cloudy": "Partly cloudy",
                    "cloudy": "Cloudy",
                    "fog": "Fog",
                    "rainy": "Rain",
                    "pouring": "Pouring",
                    "lightning": "Lightning",
                    "lightning-rainy": "Thunderstorm",
                    "snowy": "Snow",
                    "snowy-rainy": "Sleet",
                    "hail": "Hail",
                    "windy": "Windy",
                    "exceptional": "Unusual weather"
                  }
                }
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "children": [
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "when": {
                      "bind": "weather.rainAt"
                    },
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 1,
                        "when": {
                          "bind": "weather.rainAt"
                        },
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "text": "Rain at"
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "tabular": true,
                            "text": {
                              "op": "format",
                              "value": {
                                "bind": "weather.rainAt"
                              },
                              "style": "hourOfDay"
                            }
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "when": {
                      "op": "not",
                      "arg": {
                        "bind": "weather.rainAt"
                      }
                    },
                    "children": [
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "tabular": true,
                        "color": "secondary",
                        "when": {
                          "bind": "weather.high"
                        },
                        "text": {
                          "op": "join",
                          "args": [
                            {
                              "op": "join",
                              "args": [
                                "H ",
                                {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.high"
                                  },
                                  "style": "number",
                                  "digits": 0,
                                  "unit": "°"
                                }
                              ],
                              "separator": ""
                            },
                            {
                              "op": "join",
                              "args": [
                                "L ",
                                {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.low"
                                  },
                                  "style": "number",
                                  "digits": 0,
                                  "unit": "°"
                                }
                              ],
                              "separator": ""
                            }
                          ],
                          "separator": "  "
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "shape",
            "shape": "rule",
            "fill": "fillStrong"
          },
          {
            "type": "repeat",
            "gap": 1.5,
            "where": {
              "op": "compare",
              "cmp": "gte",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "item.time"
                  },
                  "style": "dayOffset"
                },
                1
              ]
            },
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "items": {
              "bind": "weather.daily"
            },
            "limit": 6,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 1,
              "children": [
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 0,
                  "grow": true,
                  "children": [
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "start",
                      "children": [
                        {
                          "type": "text",
                          "role": "label",
                          "lines": 1,
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "weekday"
                          }
                        }
                      ]
                    },
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "center",
                      "children": [
                        {
                          "type": "stack",
                          "axis": "horizontal",
                          "gap": 1,
                          "children": [
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "sunny"
                                ]
                              },
                              "icon": {
                                "name": "sunny"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "clear-night"
                                ]
                              },
                              "icon": {
                                "name": "bedtime"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "partly-cloudy"
                                ]
                              },
                              "icon": {
                                "name": "partly_cloudy_day"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "cloudy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "fog"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "cloud"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "exceptional"
                                ]
                              },
                              "icon": {
                                "name": "warning"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "pouring"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "lightning-rainy"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "rainy"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "lightning"
                                ]
                              },
                              "icon": {
                                "name": "bolt"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy-rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "hail"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "ac_unit"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "windy"
                                ]
                              },
                              "icon": {
                                "name": "air"
                              },
                              "fill": true,
                              "size": "medium"
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 2,
                  "grow": true,
                  "justify": "end",
                  "children": [
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "color": "secondary",
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.low"
                        },
                        "style": "number",
                        "digits": 0,
                        "pad": 2
                      }
                    },
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.high"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    }
                  ]
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  }
                ]
              }
            },
            "text": "No daily forecast"
          }
        ]
      }
    },
    {
      "footprint": "6x3",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3,
        "justify": "between",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "start",
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0.5,
                "grow": true,
                "align": "start",
                "children": [
                  {
                    "type": "text",
                    "role": "caption",
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "weather.location"
                        },
                        {
                          "bind": "setting.label"
                        }
                      ]
                    }
                  },
                  {
                    "type": "text",
                    "role": "display",
                    "lines": 1,
                    "tabular": true,
                    "when": {
                      "bind": "weather.temperature"
                    },
                    "text": {
                      "op": "format",
                      "value": {
                        "bind": "weather.temperature"
                      },
                      "style": "number",
                      "digits": 0,
                      "unit": "°"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0.5,
                "align": "end",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 1,
                    "children": [
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "sunny"
                          ]
                        },
                        "icon": {
                          "name": "sunny"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "clear-night"
                          ]
                        },
                        "icon": {
                          "name": "bedtime"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "partly-cloudy"
                          ]
                        },
                        "icon": {
                          "name": "partly_cloudy_day"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "cloudy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "fog"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "cloud"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "exceptional"
                          ]
                        },
                        "icon": {
                          "name": "warning"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "rainy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "pouring"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "lightning-rainy"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "rainy"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "lightning"
                          ]
                        },
                        "icon": {
                          "name": "bolt"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "snowy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "snowy-rainy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "hail"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "ac_unit"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "windy"
                          ]
                        },
                        "icon": {
                          "name": "air"
                        },
                        "fill": true
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "when": {
                          "bind": "weather.condition"
                        },
                        "text": {
                          "op": "match",
                          "value": {
                            "bind": "weather.condition"
                          },
                          "cases": {
                            "sunny": "Sunny",
                            "clear-night": "Clear",
                            "partly-cloudy": "Partly cloudy",
                            "cloudy": "Cloudy",
                            "fog": "Fog",
                            "rainy": "Rain",
                            "pouring": "Pouring",
                            "lightning": "Lightning",
                            "lightning-rainy": "Thunderstorm",
                            "snowy": "Snow",
                            "snowy-rainy": "Sleet",
                            "hail": "Hail",
                            "windy": "Windy",
                            "exceptional": "Unusual weather"
                          }
                        }
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "align": "end",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "bind": "weather.rainAt"
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "stack",
                            "axis": "horizontal",
                            "gap": 1,
                            "when": {
                              "bind": "weather.rainAt"
                            },
                            "children": [
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "text": "Rain at"
                              },
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "tabular": true,
                                "text": {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.rainAt"
                                  },
                                  "style": "hourOfDay"
                                }
                              }
                            ]
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "op": "not",
                          "arg": {
                            "bind": "weather.rainAt"
                          }
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "tabular": true,
                            "color": "secondary",
                            "when": {
                              "bind": "weather.high"
                            },
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "op": "join",
                                  "args": [
                                    "H ",
                                    {
                                      "op": "format",
                                      "value": {
                                        "bind": "weather.high"
                                      },
                                      "style": "number",
                                      "digits": 0,
                                      "unit": "°"
                                    }
                                  ],
                                  "separator": ""
                                },
                                {
                                  "op": "join",
                                  "args": [
                                    "L ",
                                    {
                                      "op": "format",
                                      "value": {
                                        "bind": "weather.low"
                                      },
                                      "style": "number",
                                      "digits": 0,
                                      "unit": "°"
                                    }
                                  ],
                                  "separator": ""
                                }
                              ],
                              "separator": "  "
                            }
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "shape",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "shape": "rule",
            "fill": "fillStrong"
          },
          {
            "type": "repeat",
            "axis": "horizontal",
            "gap": 0,
            "justify": "between",
            "where": {
              "op": "compare",
              "cmp": "gte",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "item.time"
                  },
                  "style": "dayOffset"
                },
                1
              ]
            },
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "items": {
              "bind": "weather.daily"
            },
            "limit": 8,
            "template": {
              "type": "stack",
              "axis": "vertical",
              "gap": 1,
              "align": "center",
              "children": [
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.time"
                    },
                    "style": "weekday"
                  }
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "sunny"
                    ]
                  },
                  "icon": {
                    "name": "sunny"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "clear-night"
                    ]
                  },
                  "icon": {
                    "name": "bedtime"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "partly-cloudy"
                    ]
                  },
                  "icon": {
                    "name": "partly_cloudy_day"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "cloudy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "fog"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "cloud"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "exceptional"
                    ]
                  },
                  "icon": {
                    "name": "warning"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "pouring"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "lightning-rainy"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "rainy"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "lightning"
                    ]
                  },
                  "icon": {
                    "name": "bolt"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy-rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "hail"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "ac_unit"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "windy"
                    ]
                  },
                  "icon": {
                    "name": "air"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "accent",
                  "when": {
                    "op": "compare",
                    "cmp": "gte",
                    "args": [
                      {
                        "bind": "item.precipitation"
                      },
                      30
                    ]
                  },
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.precipitation"
                    },
                    "style": "percent"
                  }
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "when": {
                    "op": "not",
                    "arg": {
                      "op": "compare",
                      "cmp": "gte",
                      "args": [
                        {
                          "bind": "item.precipitation"
                        },
                        30
                      ]
                    }
                  },
                  "text": " "
                },
                {
                  "type": "text",
                  "role": "label",
                  "lines": 1,
                  "tabular": true,
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.high"
                    },
                    "style": "number",
                    "digits": 0,
                    "unit": "°"
                  }
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.low"
                    },
                    "style": "number",
                    "digits": 0,
                    "unit": "°"
                  }
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  }
                ]
              }
            },
            "text": "No daily forecast"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'ac6b01be-e3c1-4a0d-b997-721861cd782b' WHERE id = 'f0c5db06-b110-420b-b593-dc15837f1cc4';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('8f12c21a-fb74-4c00-babf-10937e9f308d', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('8f12c21a-fb74-4c00-babf-10937e9f308d', 'a1d2c1f8-9ee6-4f00-b84b-3b0bb2e917ea', '1.1.0', '6ddf8bcf9f8acfdacf0bb8d573e0193ac8e50e05b776821e54a49821b9b880fa', $widget$
{
  "formatVersion": 2,
  "key": "haku.fan",
  "release": "1.1.0",
  "title": "Fan",
  "inputs": {
    "fan": {
      "capability": "fan.control.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Fan"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "mode_fan"
    }
  },
  "container": {
    "lit": {
      "bind": "fan.isOn"
    }
  },
  "layouts": [
    {
      "footprint": "1x1",
      "root": {
        "type": "toggle",
        "content": [
          {
            "type": "icon",
            "spin": {
              "bind": "fan.isOn"
            },
            "icon": {
              "setting": "icon"
            }
          }
        ],
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "fan.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "fan.members.on"
                },
                {
                  "bind": "fan.members.total"
                }
              ]
            }
          ]
        },
        "input": "fan",
        "action": "setPower",
        "value": {
          "bind": "fan.isOn"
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
                "spin": {
                  "bind": "fan.isOn"
                },
                "icon": {
                  "setting": "icon"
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
                    "lines": 2,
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
                    "lines": 1,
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
                          "bind": "fan.isOn"
                        },
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "fan.members.on"
                                },
                                0
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "lt",
                              "args": [
                                {
                                  "bind": "fan.members.on"
                                },
                                {
                                  "bind": "fan.members.total"
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "fan.members.on"
                        },
                        "of",
                        {
                          "bind": "fan.members.total"
                        },
                        "on"
                      ],
                      "separator": " "
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
                              "bind": "fan.isOn"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "and",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "gt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      0
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "lt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      {
                                        "bind": "fan.members.total"
                                      }
                                    ]
                                  }
                                ]
                              }
                            }
                          ]
                        },
                        {
                          "bind": "fan.supports.speed"
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "fan.speed"
                          },
                          "style": "percent"
                        },
                        {
                          "bind": "fan.preset"
                        }
                      ],
                      "separator": " · "
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
                              "bind": "fan.isOn"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "and",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "gt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      0
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "lt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      {
                                        "bind": "fan.members.total"
                                      }
                                    ]
                                  }
                                ]
                              }
                            }
                          ]
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "fan.supports.speed"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "fan.preset"
                        },
                        "On"
                      ]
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
                          "op": "not",
                          "arg": {
                            "bind": "fan.isOn"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Off"
                  }
                ]
              }
            ]
          }
        ],
        "contentLayout": "named",
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "fan.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "fan.members.on"
                },
                {
                  "bind": "fan.members.total"
                }
              ]
            }
          ]
        },
        "input": "fan",
        "action": "setPower",
        "value": {
          "bind": "fan.isOn"
        }
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "slider",
        "axis": "vertical",
        "content": [
          {
            "type": "icon",
            "spin": {
              "bind": "fan.isOn"
            },
            "icon": {
              "setting": "icon"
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
                "lines": 2,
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
                "lines": 1,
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
                      "bind": "fan.isOn"
                    },
                    {
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "gt",
                          "args": [
                            {
                              "bind": "fan.members.on"
                            },
                            0
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "lt",
                          "args": [
                            {
                              "bind": "fan.members.on"
                            },
                            {
                              "bind": "fan.members.total"
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "bind": "fan.members.on"
                    },
                    "of",
                    {
                      "bind": "fan.members.total"
                    },
                    "on"
                  ],
                  "separator": " "
                }
              },
              {
                "type": "text",
                "role": "label",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "and",
                      "args": [
                        {
                          "op": "not",
                          "arg": {
                            "bind": "status"
                          }
                        },
                        {
                          "bind": "fan.isOn"
                        },
                        {
                          "op": "not",
                          "arg": {
                            "op": "and",
                            "args": [
                              {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "bind": "fan.members.on"
                                  },
                                  0
                                ]
                              },
                              {
                                "op": "compare",
                                "cmp": "lt",
                                "args": [
                                  {
                                    "bind": "fan.members.on"
                                  },
                                  {
                                    "bind": "fan.members.total"
                                  }
                                ]
                              }
                            ]
                          }
                        }
                      ]
                    },
                    {
                      "bind": "fan.supports.speed"
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "fan.speed"
                      },
                      "style": "percent"
                    },
                    {
                      "bind": "fan.preset"
                    }
                  ],
                  "separator": " · "
                }
              },
              {
                "type": "text",
                "role": "label",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "and",
                      "args": [
                        {
                          "op": "not",
                          "arg": {
                            "bind": "status"
                          }
                        },
                        {
                          "bind": "fan.isOn"
                        },
                        {
                          "op": "not",
                          "arg": {
                            "op": "and",
                            "args": [
                              {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "bind": "fan.members.on"
                                  },
                                  0
                                ]
                              },
                              {
                                "op": "compare",
                                "cmp": "lt",
                                "args": [
                                  {
                                    "bind": "fan.members.on"
                                  },
                                  {
                                    "bind": "fan.members.total"
                                  }
                                ]
                              }
                            ]
                          }
                        }
                      ]
                    },
                    {
                      "op": "not",
                      "arg": {
                        "bind": "fan.supports.speed"
                      }
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "bind": "fan.preset"
                    },
                    "On"
                  ]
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
                      "op": "not",
                      "arg": {
                        "bind": "fan.isOn"
                      }
                    }
                  ]
                },
                "lines": 1,
                "text": "Off"
              }
            ]
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "fan.isOn"
          }
        },
        "input": "fan",
        "action": "setSpeed",
        "value": {
          "bind": "fan.speed"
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
                "spin": {
                  "bind": "fan.isOn"
                },
                "icon": {
                  "setting": "icon"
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
                    "lines": 1,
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
                          "bind": "fan.isOn"
                        },
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "fan.members.on"
                                },
                                0
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "lt",
                              "args": [
                                {
                                  "bind": "fan.members.on"
                                },
                                {
                                  "bind": "fan.members.total"
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "fan.members.on"
                        },
                        "of",
                        {
                          "bind": "fan.members.total"
                        },
                        "on"
                      ],
                      "separator": " "
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
                              "bind": "fan.isOn"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "and",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "gt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      0
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "lt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      {
                                        "bind": "fan.members.total"
                                      }
                                    ]
                                  }
                                ]
                              }
                            }
                          ]
                        },
                        {
                          "bind": "fan.supports.speed"
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "fan.speed"
                          },
                          "style": "percent"
                        },
                        {
                          "bind": "fan.preset"
                        }
                      ],
                      "separator": " · "
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "bind": "status"
                              }
                            },
                            {
                              "bind": "fan.isOn"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "and",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "gt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      0
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "lt",
                                    "args": [
                                      {
                                        "bind": "fan.members.on"
                                      },
                                      {
                                        "bind": "fan.members.total"
                                      }
                                    ]
                                  }
                                ]
                              }
                            }
                          ]
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "fan.supports.speed"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "fan.preset"
                        },
                        "On"
                      ]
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
                          "op": "not",
                          "arg": {
                            "bind": "fan.isOn"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Off"
                  }
                ]
              }
            ]
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "fan.isOn"
          }
        },
        "input": "fan",
        "action": "setSpeed",
        "value": {
          "bind": "fan.speed"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    }
  ],
  "drawer": {
    "sections": [
      {
        "rows": [
          {
            "kind": "toggle",
            "label": "Power",
            "input": "fan",
            "action": "setPower",
            "value": {
              "bind": "fan.isOn"
            },
            "icon": "mode_fan"
          },
          {
            "kind": "level",
            "label": "Speed",
            "input": "fan",
            "action": "setSpeed",
            "value": {
              "bind": "fan.speed"
            },
            "min": 0,
            "max": 100,
            "step": 1,
            "unit": "%",
            "when": {
              "bind": "fan.supports.speed"
            }
          },
          {
            "kind": "toggle",
            "label": "Oscillate",
            "input": "fan",
            "action": "setOscillating",
            "value": {
              "bind": "fan.oscillating"
            },
            "icon": "swap_horizontal_circle",
            "when": {
              "bind": "fan.supports.oscillate"
            }
          }
        ]
      },
      {
        "label": "Preset",
        "rows": [
          {
            "kind": "choice",
            "label": "Preset",
            "input": "fan",
            "action": "setPreset",
            "value": {
              "bind": "fan.preset"
            },
            "options": {
              "bind": "fan.presets"
            }
          }
        ],
        "when": {
          "bind": "fan.supports.preset"
        }
      },
      {
        "label": "Direction",
        "rows": [
          {
            "kind": "choice",
            "label": "Direction",
            "input": "fan",
            "action": "setDirection",
            "value": {
              "bind": "fan.direction"
            },
            "options": {
              "bind": "fan.directions"
            },
            "labels": {
              "forward": "Forward",
              "reverse": "Reverse"
            },
            "icons": {
              "forward": "arrow_forward",
              "reverse": "arrow_back"
            }
          }
        ],
        "when": {
          "bind": "fan.supports.direction"
        }
      },
      {
        "label": "Fans",
        "rows": [
          {
            "kind": "toggles",
            "label": "Fans",
            "input": "fan",
            "action": "setMemberPower",
            "items": {
              "bind": "fan.members.items"
            },
            "itemLabel": {
              "bind": "item.label"
            },
            "value": {
              "bind": "item.isOn"
            },
            "args": {
              "member": {
                "bind": "item.key"
              }
            }
          }
        ]
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'a1d2c1f8-9ee6-4f00-b84b-3b0bb2e917ea' WHERE id = '8f12c21a-fb74-4c00-babf-10937e9f308d';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a63f2338-b30a-4549-8a1d-2e31bf33541b', '2.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a63f2338-b30a-4549-8a1d-2e31bf33541b', 'd9e956e4-f23b-481d-a20b-6fe1c5b990e7', '2.1.0', '3b1c3063d61ec8de0777e962d763db4545832cbd989545a245ac53d518d64ccd', $widget$
{
  "formatVersion": 2,
  "key": "haku.forecast",
  "release": "2.1.0",
  "title": "Forecast",
  "inputs": {
    "weather": {
      "capability": "weather.forecast.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Forecast"
    }
  },
  "palette": {
    "weather": {
      "light": "#59647a",
      "dark": "#59647a"
    }
  },
  "container": {
    "background": {
      "kind": "color",
      "color": {
        "op": "match",
        "value": {
          "bind": "weather.condition"
        },
        "cases": {
          "sunny": "#3f78b0",
          "clear-night": "#3f4177",
          "partly-cloudy": "#4b718b",
          "cloudy": "#646a70",
          "fog": "#646a70",
          "rainy": "#59647a",
          "pouring": "#59647a",
          "lightning": "#574477",
          "lightning-rainy": "#574477",
          "snowy": "#577782",
          "snowy-rainy": "#577782",
          "hail": "#577782",
          "windy": "#3f7773",
          "exceptional": "#914f2f"
        }
      },
      "fallback": {
        "palette": "weather"
      }
    }
  },
  "layouts": [
    {
      "footprint": "4x4",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3.5,
        "justify": "between",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "start",
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0.5,
                "grow": true,
                "align": "start",
                "children": [
                  {
                    "type": "text",
                    "role": "caption",
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "weather.location"
                        },
                        {
                          "bind": "setting.label"
                        }
                      ]
                    }
                  },
                  {
                    "type": "text",
                    "role": "display",
                    "lines": 1,
                    "tabular": true,
                    "when": {
                      "bind": "weather.temperature"
                    },
                    "text": {
                      "op": "format",
                      "value": {
                        "bind": "weather.temperature"
                      },
                      "style": "number",
                      "digits": 0,
                      "unit": "°"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0.5,
                "align": "end",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 1,
                    "children": [
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "sunny"
                          ]
                        },
                        "icon": {
                          "name": "sunny"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "clear-night"
                          ]
                        },
                        "icon": {
                          "name": "bedtime"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "partly-cloudy"
                          ]
                        },
                        "icon": {
                          "name": "partly_cloudy_day"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "cloudy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "fog"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "cloud"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "exceptional"
                          ]
                        },
                        "icon": {
                          "name": "warning"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "rainy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "pouring"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "lightning-rainy"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "rainy"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "lightning"
                          ]
                        },
                        "icon": {
                          "name": "bolt"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "snowy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "snowy-rainy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "hail"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "ac_unit"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "windy"
                          ]
                        },
                        "icon": {
                          "name": "air"
                        },
                        "fill": true
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "when": {
                          "bind": "weather.condition"
                        },
                        "text": {
                          "op": "match",
                          "value": {
                            "bind": "weather.condition"
                          },
                          "cases": {
                            "sunny": "Sunny",
                            "clear-night": "Clear",
                            "partly-cloudy": "Partly cloudy",
                            "cloudy": "Cloudy",
                            "fog": "Fog",
                            "rainy": "Rain",
                            "pouring": "Pouring",
                            "lightning": "Lightning",
                            "lightning-rainy": "Thunderstorm",
                            "snowy": "Snow",
                            "snowy-rainy": "Sleet",
                            "hail": "Hail",
                            "windy": "Windy",
                            "exceptional": "Unusual weather"
                          }
                        }
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "align": "end",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "bind": "weather.rainAt"
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "stack",
                            "axis": "horizontal",
                            "gap": 1,
                            "when": {
                              "bind": "weather.rainAt"
                            },
                            "children": [
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "text": "Rain at"
                              },
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "tabular": true,
                                "text": {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.rainAt"
                                  },
                                  "style": "hourOfDay"
                                }
                              }
                            ]
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "op": "not",
                          "arg": {
                            "bind": "weather.rainAt"
                          }
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "tabular": true,
                            "color": "secondary",
                            "when": {
                              "bind": "weather.high"
                            },
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "op": "join",
                                  "args": [
                                    "H ",
                                    {
                                      "op": "format",
                                      "value": {
                                        "bind": "weather.high"
                                      },
                                      "style": "number",
                                      "digits": 0,
                                      "unit": "°"
                                    }
                                  ],
                                  "separator": ""
                                },
                                {
                                  "op": "join",
                                  "args": [
                                    "L ",
                                    {
                                      "op": "format",
                                      "value": {
                                        "bind": "weather.low"
                                      },
                                      "style": "number",
                                      "digits": 0,
                                      "unit": "°"
                                    }
                                  ],
                                  "separator": ""
                                }
                              ],
                              "separator": "  "
                            }
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "shape",
            "when": {
              "bind": "weather.hourly.0"
            },
            "shape": "rule",
            "fill": "fillStrong"
          },
          {
            "type": "repeat",
            "axis": "horizontal",
            "gap": 0,
            "justify": "between",
            "when": {
              "bind": "weather.hourly.0"
            },
            "items": {
              "bind": "weather.hourly"
            },
            "limit": 6,
            "template": {
              "type": "stack",
              "axis": "vertical",
              "gap": 1,
              "align": "center",
              "children": [
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.time"
                    },
                    "style": "hour"
                  }
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "sunny"
                    ]
                  },
                  "icon": {
                    "name": "sunny"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "clear-night"
                    ]
                  },
                  "icon": {
                    "name": "bedtime"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "partly-cloudy"
                    ]
                  },
                  "icon": {
                    "name": "partly_cloudy_day"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "cloudy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "fog"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "cloud"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "exceptional"
                    ]
                  },
                  "icon": {
                    "name": "warning"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "pouring"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "lightning-rainy"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "rainy"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "lightning"
                    ]
                  },
                  "icon": {
                    "name": "bolt"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy-rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "hail"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "ac_unit"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "windy"
                    ]
                  },
                  "icon": {
                    "name": "air"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "accent",
                  "when": {
                    "op": "compare",
                    "cmp": "gte",
                    "args": [
                      {
                        "bind": "item.precipitation"
                      },
                      30
                    ]
                  },
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.precipitation"
                    },
                    "style": "percent"
                  }
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "when": {
                    "op": "not",
                    "arg": {
                      "op": "compare",
                      "cmp": "gte",
                      "args": [
                        {
                          "bind": "item.precipitation"
                        },
                        30
                      ]
                    }
                  },
                  "text": " "
                },
                {
                  "type": "text",
                  "role": "label",
                  "lines": 1,
                  "tabular": true,
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.temperature"
                    },
                    "style": "number",
                    "digits": 0,
                    "unit": "°"
                  }
                }
              ]
            }
          },
          {
            "type": "shape",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "shape": "rule",
            "fill": "fillStrong"
          },
          {
            "type": "repeat",
            "gap": 1.5,
            "where": {
              "op": "compare",
              "cmp": "gte",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "item.time"
                  },
                  "style": "dayOffset"
                },
                1
              ]
            },
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "items": {
              "bind": "weather.daily"
            },
            "limit": 4,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 3,
              "children": [
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 0,
                  "grow": true,
                  "children": [
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "start",
                      "children": [
                        {
                          "type": "text",
                          "role": "label",
                          "lines": 1,
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "weekday"
                          }
                        }
                      ]
                    },
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "center",
                      "children": [
                        {
                          "type": "stack",
                          "axis": "horizontal",
                          "gap": 1,
                          "children": [
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "sunny"
                                ]
                              },
                              "icon": {
                                "name": "sunny"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "clear-night"
                                ]
                              },
                              "icon": {
                                "name": "bedtime"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "partly-cloudy"
                                ]
                              },
                              "icon": {
                                "name": "partly_cloudy_day"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "cloudy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "fog"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "cloud"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "exceptional"
                                ]
                              },
                              "icon": {
                                "name": "warning"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "pouring"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "lightning-rainy"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "rainy"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "lightning"
                                ]
                              },
                              "icon": {
                                "name": "bolt"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy-rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "hail"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "ac_unit"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "windy"
                                ]
                              },
                              "icon": {
                                "name": "air"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "text",
                              "role": "caption",
                              "lines": 1,
                              "tabular": true,
                              "color": "accent",
                              "when": {
                                "op": "compare",
                                "cmp": "gte",
                                "args": [
                                  {
                                    "bind": "item.precipitation"
                                  },
                                  30
                                ]
                              },
                              "text": {
                                "op": "format",
                                "value": {
                                  "bind": "item.precipitation"
                                },
                                "style": "percent"
                              }
                            },
                            {
                              "type": "text",
                              "role": "caption",
                              "lines": 1,
                              "tabular": true,
                              "color": "secondary",
                              "when": {
                                "op": "not",
                                "arg": {
                                  "op": "compare",
                                  "cmp": "gte",
                                  "args": [
                                    {
                                      "bind": "item.precipitation"
                                    },
                                    30
                                  ]
                                }
                              },
                              "text": {
                                "op": "format",
                                "value": {
                                  "bind": "item.precipitation"
                                },
                                "style": "percent"
                              }
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 2,
                  "grow": true,
                  "children": [
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "color": "secondary",
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.low"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    },
                    {
                      "type": "bar",
                      "from": {
                        "bind": "item.low"
                      },
                      "min": {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        },
                        "limit": 4
                      },
                      "max": {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        },
                        "limit": 4
                      },
                      "value": {
                        "bind": "item.high"
                      }
                    },
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.high"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    }
                  ]
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  }
                ]
              }
            },
            "text": "No daily forecast"
          }
        ]
      }
    },
    {
      "footprint": "4x6",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3.5,
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "start",
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0.5,
                "grow": true,
                "align": "start",
                "children": [
                  {
                    "type": "text",
                    "role": "caption",
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "weather.location"
                        },
                        {
                          "bind": "setting.label"
                        }
                      ]
                    }
                  },
                  {
                    "type": "text",
                    "role": "display",
                    "lines": 1,
                    "tabular": true,
                    "when": {
                      "bind": "weather.temperature"
                    },
                    "text": {
                      "op": "format",
                      "value": {
                        "bind": "weather.temperature"
                      },
                      "style": "number",
                      "digits": 0,
                      "unit": "°"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0.5,
                "align": "end",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 1,
                    "children": [
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "sunny"
                          ]
                        },
                        "icon": {
                          "name": "sunny"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "clear-night"
                          ]
                        },
                        "icon": {
                          "name": "bedtime"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "partly-cloudy"
                          ]
                        },
                        "icon": {
                          "name": "partly_cloudy_day"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "cloudy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "fog"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "cloud"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "exceptional"
                          ]
                        },
                        "icon": {
                          "name": "warning"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "rainy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "pouring"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "lightning-rainy"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "rainy"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "lightning"
                          ]
                        },
                        "icon": {
                          "name": "bolt"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "or",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "snowy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "snowy-rainy"
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "weather.condition"
                                },
                                "hail"
                              ]
                            }
                          ]
                        },
                        "icon": {
                          "name": "ac_unit"
                        },
                        "fill": true
                      },
                      {
                        "type": "icon",
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "windy"
                          ]
                        },
                        "icon": {
                          "name": "air"
                        },
                        "fill": true
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "when": {
                          "bind": "weather.condition"
                        },
                        "text": {
                          "op": "match",
                          "value": {
                            "bind": "weather.condition"
                          },
                          "cases": {
                            "sunny": "Sunny",
                            "clear-night": "Clear",
                            "partly-cloudy": "Partly cloudy",
                            "cloudy": "Cloudy",
                            "fog": "Fog",
                            "rainy": "Rain",
                            "pouring": "Pouring",
                            "lightning": "Lightning",
                            "lightning-rainy": "Thunderstorm",
                            "snowy": "Snow",
                            "snowy-rainy": "Sleet",
                            "hail": "Hail",
                            "windy": "Windy",
                            "exceptional": "Unusual weather"
                          }
                        }
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "align": "end",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "bind": "weather.rainAt"
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "stack",
                            "axis": "horizontal",
                            "gap": 1,
                            "when": {
                              "bind": "weather.rainAt"
                            },
                            "children": [
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "text": "Rain at"
                              },
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "tabular": true,
                                "text": {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.rainAt"
                                  },
                                  "style": "hourOfDay"
                                }
                              }
                            ]
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "op": "not",
                          "arg": {
                            "bind": "weather.rainAt"
                          }
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "tabular": true,
                            "color": "secondary",
                            "when": {
                              "bind": "weather.high"
                            },
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "op": "join",
                                  "args": [
                                    "H ",
                                    {
                                      "op": "format",
                                      "value": {
                                        "bind": "weather.high"
                                      },
                                      "style": "number",
                                      "digits": 0,
                                      "unit": "°"
                                    }
                                  ],
                                  "separator": ""
                                },
                                {
                                  "op": "join",
                                  "args": [
                                    "L ",
                                    {
                                      "op": "format",
                                      "value": {
                                        "bind": "weather.low"
                                      },
                                      "style": "number",
                                      "digits": 0,
                                      "unit": "°"
                                    }
                                  ],
                                  "separator": ""
                                }
                              ],
                              "separator": "  "
                            }
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "shape",
            "when": {
              "bind": "weather.hourly.0"
            },
            "shape": "rule",
            "fill": "fillStrong"
          },
          {
            "type": "repeat",
            "axis": "horizontal",
            "gap": 0,
            "justify": "between",
            "when": {
              "bind": "weather.hourly.0"
            },
            "items": {
              "bind": "weather.hourly"
            },
            "limit": 6,
            "template": {
              "type": "stack",
              "axis": "vertical",
              "gap": 1,
              "align": "center",
              "children": [
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.time"
                    },
                    "style": "hour"
                  }
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "sunny"
                    ]
                  },
                  "icon": {
                    "name": "sunny"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "clear-night"
                    ]
                  },
                  "icon": {
                    "name": "bedtime"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "partly-cloudy"
                    ]
                  },
                  "icon": {
                    "name": "partly_cloudy_day"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "cloudy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "fog"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "cloud"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "exceptional"
                    ]
                  },
                  "icon": {
                    "name": "warning"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "pouring"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "lightning-rainy"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "rainy"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "lightning"
                    ]
                  },
                  "icon": {
                    "name": "bolt"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy-rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "hail"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "ac_unit"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "windy"
                    ]
                  },
                  "icon": {
                    "name": "air"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "accent",
                  "when": {
                    "op": "compare",
                    "cmp": "gte",
                    "args": [
                      {
                        "bind": "item.precipitation"
                      },
                      30
                    ]
                  },
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.precipitation"
                    },
                    "style": "percent"
                  }
                },
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "when": {
                    "op": "not",
                    "arg": {
                      "op": "compare",
                      "cmp": "gte",
                      "args": [
                        {
                          "bind": "item.precipitation"
                        },
                        30
                      ]
                    }
                  },
                  "text": " "
                },
                {
                  "type": "text",
                  "role": "label",
                  "lines": 1,
                  "tabular": true,
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.temperature"
                    },
                    "style": "number",
                    "digits": 0,
                    "unit": "°"
                  }
                }
              ]
            }
          },
          {
            "type": "shape",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "shape": "rule",
            "fill": "fillStrong"
          },
          {
            "type": "repeat",
            "gap": 1.5,
            "where": {
              "op": "compare",
              "cmp": "gte",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "item.time"
                  },
                  "style": "dayOffset"
                },
                1
              ]
            },
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "max",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "high",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "ne",
                  "args": [
                    {
                      "op": "min",
                      "list": {
                        "bind": "weather.daily"
                      },
                      "field": "low",
                      "where": {
                        "op": "compare",
                        "cmp": "gte",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "dayOffset"
                          },
                          1
                        ]
                      }
                    },
                    null
                  ]
                }
              ]
            },
            "grow": true,
            "justify": "between",
            "items": {
              "bind": "weather.daily"
            },
            "limit": 8,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 3,
              "children": [
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 0,
                  "grow": true,
                  "children": [
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "start",
                      "children": [
                        {
                          "type": "text",
                          "role": "label",
                          "lines": 1,
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "weekday"
                          }
                        }
                      ]
                    },
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0,
                      "grow": true,
                      "align": "center",
                      "children": [
                        {
                          "type": "stack",
                          "axis": "horizontal",
                          "gap": 1,
                          "children": [
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "sunny"
                                ]
                              },
                              "icon": {
                                "name": "sunny"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "clear-night"
                                ]
                              },
                              "icon": {
                                "name": "bedtime"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "partly-cloudy"
                                ]
                              },
                              "icon": {
                                "name": "partly_cloudy_day"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "cloudy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "fog"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "cloud"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "exceptional"
                                ]
                              },
                              "icon": {
                                "name": "warning"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "pouring"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "lightning-rainy"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "rainy"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "lightning"
                                ]
                              },
                              "icon": {
                                "name": "bolt"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "or",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "snowy-rainy"
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "item.condition"
                                      },
                                      "hail"
                                    ]
                                  }
                                ]
                              },
                              "icon": {
                                "name": "ac_unit"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "icon",
                              "when": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "item.condition"
                                  },
                                  "windy"
                                ]
                              },
                              "icon": {
                                "name": "air"
                              },
                              "fill": true,
                              "size": "medium"
                            },
                            {
                              "type": "text",
                              "role": "caption",
                              "lines": 1,
                              "tabular": true,
                              "color": "accent",
                              "when": {
                                "op": "compare",
                                "cmp": "gte",
                                "args": [
                                  {
                                    "bind": "item.precipitation"
                                  },
                                  30
                                ]
                              },
                              "text": {
                                "op": "format",
                                "value": {
                                  "bind": "item.precipitation"
                                },
                                "style": "percent"
                              }
                            },
                            {
                              "type": "text",
                              "role": "caption",
                              "lines": 1,
                              "tabular": true,
                              "color": "secondary",
                              "when": {
                                "op": "not",
                                "arg": {
                                  "op": "compare",
                                  "cmp": "gte",
                                  "args": [
                                    {
                                      "bind": "item.precipitation"
                                    },
                                    30
                                  ]
                                }
                              },
                              "text": {
                                "op": "format",
                                "value": {
                                  "bind": "item.precipitation"
                                },
                                "style": "percent"
                              }
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 2,
                  "grow": true,
                  "children": [
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "color": "secondary",
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.low"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    },
                    {
                      "type": "bar",
                      "from": {
                        "bind": "item.low"
                      },
                      "min": {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        },
                        "limit": 8
                      },
                      "max": {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        },
                        "limit": 8
                      },
                      "value": {
                        "bind": "item.high"
                      }
                    },
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.high"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    }
                  ]
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "ne",
                    "args": [
                      {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low",
                        "where": {
                          "op": "compare",
                          "cmp": "gte",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            1
                          ]
                        }
                      },
                      null
                    ]
                  }
                ]
              }
            },
            "text": "No daily forecast"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'd9e956e4-f23b-481d-a20b-6fe1c5b990e7' WHERE id = 'a63f2338-b30a-4549-8a1d-2e31bf33541b';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('708a4f70-e180-47ed-8378-43a8252d16c4', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('708a4f70-e180-47ed-8378-43a8252d16c4', '505f389f-6a68-46a9-9352-fa92b770dc26', '1.1.0', '96b7abee47f2bc92a1ae1118cd89c04668637cfa943e1377417a7ecdaac65cd2', $widget$
{
  "formatVersion": 2,
  "key": "haku.garage",
  "release": "1.1.0",
  "title": "Garage door",
  "inputs": {
    "cover": {
      "capability": "cover.position.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Garage"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "garage_home"
    }
  },
  "container": {
    "attention": {
      "op": "compare",
      "cmp": "eq",
      "args": [
        {
          "bind": "cover.state"
        },
        "open"
      ]
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "button",
        "actionCases": {
          "value": {
            "bind": "cover.state"
          },
          "cases": {
            "open": "close",
            "opening": "stop",
            "closing": "stop"
          }
        },
        "label": {
          "op": "join",
          "args": [
            {
              "op": "match",
              "value": {
                "bind": "cover.state"
              },
              "cases": {
                "closed": "Open",
                "open": "Close",
                "opening": "Stop",
                "closing": "Stop"
              }
            },
            {
              "bind": "setting.label"
            }
          ],
          "separator": " "
        },
        "content": [
          {
            "type": "icon",
            "chip": true,
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "opening"
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "closing"
                    ]
                  }
                ]
              }
            },
            "icon": {
              "setting": "icon"
            }
          },
          {
            "type": "overlay",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "opening"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "closing"
                  ]
                }
              ]
            },
            "children": [
              {
                "type": "icon",
                "chip": true,
                "fill": true,
                "when": {
                  "bind": "cover.supports.stop"
                },
                "icon": {
                  "name": "stop"
                }
              },
              {
                "type": "icon",
                "chip": true,
                "when": {
                  "op": "not",
                  "arg": {
                    "bind": "cover.supports.stop"
                  }
                },
                "icon": {
                  "setting": "icon"
                }
              },
              {
                "type": "ring",
                "indeterminate": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.position"
                    },
                    null
                  ]
                },
                "value": {
                  "bind": "cover.position"
                }
              }
            ]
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
                "lines": 1,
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "open"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Open",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.since"
                      },
                      "style": "elapsed"
                    }
                  ],
                  "separator": " · "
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
                }
              }
            ]
          }
        ],
        "input": "cover",
        "action": "open"
      }
    },
    {
      "footprint": "4x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 3,
        "children": [
          {
            "type": "icon",
            "chip": true,
            "icon": {
              "setting": "icon"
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
                "lines": 1,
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "open"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Open",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.since"
                      },
                      "style": "elapsed"
                    }
                  ],
                  "separator": " · "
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
                }
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "button",
            "label": "Open",
            "icon": {
              "name": "keyboard_arrow_up"
            },
            "presentation": "pill",
            "when": {
              "op": "and",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "closed"
                  ]
                },
                {
                  "bind": "cover.supports.open"
                }
              ]
            },
            "input": "cover",
            "action": "open"
          },
          {
            "type": "button",
            "label": "Close",
            "icon": {
              "name": "keyboard_arrow_down"
            },
            "presentation": "pill",
            "when": {
              "op": "and",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "open"
                  ]
                },
                {
                  "bind": "cover.supports.close"
                }
              ]
            },
            "input": "cover",
            "action": "close"
          },
          {
            "type": "button",
            "label": "Stop",
            "icon": {
              "name": "stop"
            },
            "presentation": "pill",
            "accent": true,
            "when": {
              "op": "and",
              "args": [
                {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                {
                  "bind": "cover.supports.stop"
                }
              ]
            },
            "input": "cover",
            "action": "stop"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '505f389f-6a68-46a9-9352-fa92b770dc26' WHERE id = '708a4f70-e180-47ed-8378-43a8252d16c4';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('f6cb564c-71a7-4d06-b410-ba72eb12d293', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('f6cb564c-71a7-4d06-b410-ba72eb12d293', 'a289d0c5-70d2-4119-b416-711ab8503661', '1.1.0', 'e713c1a5824293a4c2e16a3bc379118f1ff5e076ed8cb01aefcbcf3d2d5bc003', $widget$
{
  "formatVersion": 2,
  "key": "haku.hourly",
  "release": "1.1.0",
  "title": "Hourly forecast",
  "inputs": {
    "weather": {
      "capability": "weather.forecast.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Hourly forecast"
    }
  },
  "palette": {
    "weather": {
      "light": "#59647a",
      "dark": "#59647a"
    }
  },
  "container": {
    "background": {
      "kind": "color",
      "color": {
        "op": "match",
        "value": {
          "bind": "weather.condition"
        },
        "cases": {
          "sunny": "#3f78b0",
          "clear-night": "#3f4177",
          "partly-cloudy": "#4b718b",
          "cloudy": "#646a70",
          "fog": "#646a70",
          "rainy": "#59647a",
          "pouring": "#59647a",
          "lightning": "#574477",
          "lightning-rainy": "#574477",
          "snowy": "#577782",
          "snowy-rainy": "#577782",
          "hail": "#577782",
          "windy": "#3f7773",
          "exceptional": "#914f2f"
        }
      },
      "fallback": {
        "palette": "weather"
      }
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 1,
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 1,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "tabular": true,
                "when": {
                  "bind": "weather.temperature"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.temperature"
                  },
                  "style": "number",
                  "digits": 0,
                  "unit": "°"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "sunny"
                  ]
                },
                "icon": {
                  "name": "sunny"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "clear-night"
                  ]
                },
                "icon": {
                  "name": "bedtime"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "partly-cloudy"
                  ]
                },
                "icon": {
                  "name": "partly_cloudy_day"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "cloudy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "fog"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "cloud"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "exceptional"
                  ]
                },
                "icon": {
                  "name": "warning"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "rainy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "pouring"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "lightning-rainy"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "rainy"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "lightning"
                  ]
                },
                "icon": {
                  "name": "bolt"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "snowy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "snowy-rainy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "hail"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "ac_unit"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "windy"
                  ]
                },
                "icon": {
                  "name": "air"
                },
                "fill": true
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "repeat",
            "gap": 0.5,
            "when": {
              "bind": "weather.hourly.0"
            },
            "items": {
              "bind": "weather.hourly"
            },
            "limit": 4,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 2.5,
              "children": [
                {
                  "type": "text",
                  "role": "label",
                  "lines": 1,
                  "tabular": true,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.time"
                    },
                    "style": "hourOfDay",
                    "pad": 2
                  }
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "sunny"
                    ]
                  },
                  "icon": {
                    "name": "sunny"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "clear-night"
                    ]
                  },
                  "icon": {
                    "name": "bedtime"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "partly-cloudy"
                    ]
                  },
                  "icon": {
                    "name": "partly_cloudy_day"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "cloudy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "fog"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "cloud"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "exceptional"
                    ]
                  },
                  "icon": {
                    "name": "warning"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "pouring"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "lightning-rainy"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "rainy"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "lightning"
                    ]
                  },
                  "icon": {
                    "name": "bolt"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy-rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "hail"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "ac_unit"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "windy"
                    ]
                  },
                  "icon": {
                    "name": "air"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 0,
                  "grow": true,
                  "justify": "end",
                  "children": [
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.temperature"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    }
                  ]
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "bind": "weather.hourly.0"
              }
            },
            "text": "No hourly forecast"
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
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "start",
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "grow": true,
                "align": "start",
                "children": [
                  {
                    "type": "text",
                    "role": "caption",
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "weather.location"
                        },
                        {
                          "bind": "setting.label"
                        }
                      ]
                    }
                  },
                  {
                    "type": "text",
                    "role": "display",
                    "lines": 1,
                    "tabular": true,
                    "when": {
                      "bind": "weather.temperature"
                    },
                    "text": {
                      "op": "format",
                      "value": {
                        "bind": "weather.temperature"
                      },
                      "style": "number",
                      "digits": 0,
                      "unit": "°"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0.5,
                "align": "end",
                "children": [
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "sunny"
                      ]
                    },
                    "icon": {
                      "name": "sunny"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "clear-night"
                      ]
                    },
                    "icon": {
                      "name": "bedtime"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "partly-cloudy"
                      ]
                    },
                    "icon": {
                      "name": "partly_cloudy_day"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "cloudy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "fog"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "cloud"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "exceptional"
                      ]
                    },
                    "icon": {
                      "name": "warning"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "rainy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "pouring"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "lightning-rainy"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "rainy"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "lightning"
                      ]
                    },
                    "icon": {
                      "name": "bolt"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "snowy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "snowy-rainy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "hail"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "ac_unit"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "windy"
                      ]
                    },
                    "icon": {
                      "name": "air"
                    },
                    "fill": true
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "align": "end",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "bind": "weather.rainAt"
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "stack",
                            "axis": "horizontal",
                            "gap": 1,
                            "when": {
                              "bind": "weather.rainAt"
                            },
                            "children": [
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "text": "Rain at"
                              },
                              {
                                "type": "text",
                                "role": "label",
                                "lines": 1,
                                "tabular": true,
                                "text": {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.rainAt"
                                  },
                                  "style": "hourOfDay"
                                }
                              }
                            ]
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "gap": 0,
                        "when": {
                          "op": "not",
                          "arg": {
                            "bind": "weather.rainAt"
                          }
                        },
                        "align": "end",
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "when": {
                              "bind": "weather.condition"
                            },
                            "text": {
                              "op": "match",
                              "value": {
                                "bind": "weather.condition"
                              },
                              "cases": {
                                "sunny": "Sunny",
                                "clear-night": "Clear",
                                "partly-cloudy": "Partly cloudy",
                                "cloudy": "Cloudy",
                                "fog": "Fog",
                                "rainy": "Rain",
                                "pouring": "Pouring",
                                "lightning": "Lightning",
                                "lightning-rainy": "Thunderstorm",
                                "snowy": "Snow",
                                "snowy-rainy": "Sleet",
                                "hail": "Hail",
                                "windy": "Windy",
                                "exceptional": "Unusual weather"
                              }
                            }
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "repeat",
            "axis": "horizontal",
            "gap": 0,
            "justify": "between",
            "when": {
              "bind": "weather.hourly.0"
            },
            "items": {
              "bind": "weather.hourly"
            },
            "limit": 6,
            "template": {
              "type": "stack",
              "axis": "vertical",
              "gap": 0.5,
              "align": "center",
              "children": [
                {
                  "type": "text",
                  "role": "caption",
                  "lines": 1,
                  "tabular": true,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.time"
                    },
                    "style": "hour"
                  }
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "sunny"
                    ]
                  },
                  "icon": {
                    "name": "sunny"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "clear-night"
                    ]
                  },
                  "icon": {
                    "name": "bedtime"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "partly-cloudy"
                    ]
                  },
                  "icon": {
                    "name": "partly_cloudy_day"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "cloudy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "fog"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "cloud"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "exceptional"
                    ]
                  },
                  "icon": {
                    "name": "warning"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "pouring"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "lightning-rainy"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "rainy"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "lightning"
                    ]
                  },
                  "icon": {
                    "name": "bolt"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy-rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "hail"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "ac_unit"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "windy"
                    ]
                  },
                  "icon": {
                    "name": "air"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "text",
                  "role": "label",
                  "lines": 1,
                  "tabular": true,
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.temperature"
                    },
                    "style": "number",
                    "digits": 0,
                    "unit": "°"
                  }
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "bind": "weather.hourly.0"
              }
            },
            "text": "No hourly forecast"
          }
        ]
      }
    },
    {
      "footprint": "2x4",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3,
        "children": [
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0.5,
            "align": "stretch",
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 1,
                "align": "start",
                "children": [
                  {
                    "type": "text",
                    "role": "caption",
                    "lines": 1,
                    "grow": true,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "weather.location"
                        },
                        {
                          "bind": "setting.label"
                        }
                      ]
                    }
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "sunny"
                      ]
                    },
                    "icon": {
                      "name": "sunny"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "clear-night"
                      ]
                    },
                    "icon": {
                      "name": "bedtime"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "partly-cloudy"
                      ]
                    },
                    "icon": {
                      "name": "partly_cloudy_day"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "cloudy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "fog"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "cloud"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "exceptional"
                      ]
                    },
                    "icon": {
                      "name": "warning"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "rainy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "pouring"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "lightning-rainy"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "rainy"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "lightning"
                      ]
                    },
                    "icon": {
                      "name": "bolt"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "snowy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "snowy-rainy"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "weather.condition"
                            },
                            "hail"
                          ]
                        }
                      ]
                    },
                    "icon": {
                      "name": "ac_unit"
                    },
                    "fill": true
                  },
                  {
                    "type": "icon",
                    "when": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "windy"
                      ]
                    },
                    "icon": {
                      "name": "air"
                    },
                    "fill": true
                  }
                ]
              },
              {
                "type": "text",
                "role": "display",
                "lines": 1,
                "tabular": true,
                "when": {
                  "bind": "weather.temperature"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.temperature"
                  },
                  "style": "number",
                  "digits": 0,
                  "unit": "°"
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "bind": "weather.condition"
                },
                "text": {
                  "op": "match",
                  "value": {
                    "bind": "weather.condition"
                  },
                  "cases": {
                    "sunny": "Sunny",
                    "clear-night": "Clear",
                    "partly-cloudy": "Partly cloudy",
                    "cloudy": "Cloudy",
                    "fog": "Fog",
                    "rainy": "Rain",
                    "pouring": "Pouring",
                    "lightning": "Lightning",
                    "lightning-rainy": "Thunderstorm",
                    "snowy": "Snow",
                    "snowy-rainy": "Sleet",
                    "hail": "Hail",
                    "windy": "Windy",
                    "exceptional": "Unusual weather"
                  }
                }
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "children": [
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "when": {
                      "bind": "weather.rainAt"
                    },
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 1,
                        "when": {
                          "bind": "weather.rainAt"
                        },
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "text": "Rain at"
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "tabular": true,
                            "text": {
                              "op": "format",
                              "value": {
                                "bind": "weather.rainAt"
                              },
                              "style": "hourOfDay"
                            }
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "when": {
                      "op": "not",
                      "arg": {
                        "bind": "weather.rainAt"
                      }
                    },
                    "children": [
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "tabular": true,
                        "color": "secondary",
                        "when": {
                          "bind": "weather.high"
                        },
                        "text": {
                          "op": "join",
                          "args": [
                            {
                              "op": "join",
                              "args": [
                                "H ",
                                {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.high"
                                  },
                                  "style": "number",
                                  "digits": 0,
                                  "unit": "°"
                                }
                              ],
                              "separator": ""
                            },
                            {
                              "op": "join",
                              "args": [
                                "L ",
                                {
                                  "op": "format",
                                  "value": {
                                    "bind": "weather.low"
                                  },
                                  "style": "number",
                                  "digits": 0,
                                  "unit": "°"
                                }
                              ],
                              "separator": ""
                            }
                          ],
                          "separator": "  "
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "shape",
            "shape": "rule",
            "fill": "fillStrong"
          },
          {
            "type": "repeat",
            "gap": 1.5,
            "when": {
              "bind": "weather.hourly.0"
            },
            "items": {
              "bind": "weather.hourly"
            },
            "limit": 6,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 2.5,
              "children": [
                {
                  "type": "text",
                  "role": "label",
                  "lines": 1,
                  "tabular": true,
                  "color": "secondary",
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.time"
                    },
                    "style": "hourOfDay",
                    "pad": 2
                  }
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "sunny"
                    ]
                  },
                  "icon": {
                    "name": "sunny"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "clear-night"
                    ]
                  },
                  "icon": {
                    "name": "bedtime"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "partly-cloudy"
                    ]
                  },
                  "icon": {
                    "name": "partly_cloudy_day"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "cloudy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "fog"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "cloud"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "exceptional"
                    ]
                  },
                  "icon": {
                    "name": "warning"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "pouring"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "lightning-rainy"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "rainy"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "lightning"
                    ]
                  },
                  "icon": {
                    "name": "bolt"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "or",
                    "args": [
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "snowy-rainy"
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "item.condition"
                          },
                          "hail"
                        ]
                      }
                    ]
                  },
                  "icon": {
                    "name": "ac_unit"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "icon",
                  "when": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "item.condition"
                      },
                      "windy"
                    ]
                  },
                  "icon": {
                    "name": "air"
                  },
                  "fill": true,
                  "size": "medium"
                },
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 0,
                  "grow": true,
                  "justify": "end",
                  "children": [
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "tabular": true,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.temperature"
                        },
                        "style": "number",
                        "digits": 0,
                        "unit": "°",
                        "pad": 2
                      }
                    }
                  ]
                }
              ]
            }
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "color": "secondary",
            "when": {
              "op": "not",
              "arg": {
                "bind": "weather.hourly.0"
              }
            },
            "text": "No hourly forecast"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'a289d0c5-70d2-4119-b416-711ab8503661' WHERE id = 'f6cb564c-71a7-4d06-b410-ba72eb12d293';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611', '1.3.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611', '7d2dd20e-f668-4b28-b716-c585a2fc9163', '1.3.0', '85d247a053d4217d5f58f5dbf5aa785a7f0f5a0e29f969babd9d9ae1010492d7', $widget$
{
  "formatVersion": 2,
  "key": "haku.icon-switch",
  "release": "1.3.0",
  "title": "Icon switch",
  "inputs": {
    "control": {
      "capability": "control.power.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Switch"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "power"
    }
  },
  "layouts": [
    {
      "footprint": "1x1",
      "root": {
        "type": "toggle",
        "presentation": "chip",
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
            }
          }
        ],
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                {
                  "bind": "control.members.total"
                }
              ]
            }
          ]
        },
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
        }
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "toggle",
        "presentation": "chip",
        "content": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "children": [
              {
                "type": "icon",
                "icon": {
                  "setting": "icon"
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
                    "lines": 2,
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
                          "op": "and",
                          "args": [
                            {
                              "bind": "control.isOn"
                            },
                            {
                              "op": "and",
                              "args": [
                                {
                                  "op": "compare",
                                  "cmp": "gt",
                                  "args": [
                                    {
                                      "bind": "control.members.on"
                                    },
                                    0
                                  ]
                                },
                                {
                                  "op": "compare",
                                  "cmp": "lt",
                                  "args": [
                                    {
                                      "bind": "control.members.on"
                                    },
                                    {
                                      "bind": "control.members.total"
                                    }
                                  ]
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "control.members.on"
                        },
                        "of",
                        {
                          "bind": "control.members.total"
                        },
                        "on"
                      ],
                      "separator": " "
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
                          "op": "and",
                          "args": [
                            {
                              "bind": "control.isOn"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "and",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "gt",
                                    "args": [
                                      {
                                        "bind": "control.members.on"
                                      },
                                      0
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "lt",
                                    "args": [
                                      {
                                        "bind": "control.members.on"
                                      },
                                      {
                                        "bind": "control.members.total"
                                      }
                                    ]
                                  }
                                ]
                              }
                            }
                          ]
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
                            "bind": "control.isOn"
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
        "contentLayout": "named",
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                {
                  "bind": "control.members.total"
                }
              ]
            }
          ]
        },
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
        }
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "toggle",
        "presentation": "chip",
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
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
                "lines": 2,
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
                      "op": "and",
                      "args": [
                        {
                          "bind": "control.isOn"
                        },
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "control.members.on"
                                },
                                0
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "lt",
                              "args": [
                                {
                                  "bind": "control.members.on"
                                },
                                {
                                  "bind": "control.members.total"
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "bind": "control.members.on"
                    },
                    "of",
                    {
                      "bind": "control.members.total"
                    },
                    "on"
                  ],
                  "separator": " "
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
                      "op": "and",
                      "args": [
                        {
                          "bind": "control.isOn"
                        },
                        {
                          "op": "not",
                          "arg": {
                            "op": "and",
                            "args": [
                              {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "bind": "control.members.on"
                                  },
                                  0
                                ]
                              },
                              {
                                "op": "compare",
                                "cmp": "lt",
                                "args": [
                                  {
                                    "bind": "control.members.on"
                                  },
                                  {
                                    "bind": "control.members.total"
                                  }
                                ]
                              }
                            ]
                          }
                        }
                      ]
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
                        "bind": "control.isOn"
                      }
                    }
                  ]
                },
                "text": "Off"
              }
            ]
          }
        ],
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                {
                  "bind": "control.members.total"
                }
              ]
            }
          ]
        },
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
        }
      }
    }
  ],
  "drawer": {
    "sections": [
      {
        "label": "Members",
        "rows": [
          {
            "kind": "toggles",
            "label": "Members",
            "input": "control",
            "action": "setMemberPower",
            "items": {
              "bind": "control.members.items"
            },
            "itemLabel": {
              "bind": "item.label"
            },
            "value": {
              "bind": "item.isOn"
            },
            "args": {
              "member": {
                "bind": "item.key"
              }
            }
          }
        ]
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '7d2dd20e-f668-4b28-b716-c585a2fc9163' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('20dbae79-7f15-4894-af85-98a561206db0', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('20dbae79-7f15-4894-af85-98a561206db0', '14559fa5-c40d-4597-8365-130d00b6a592', '1.1.0', 'a9e28e3fa3cf15c12947fe375adbf04a2498e8ca00cbe3d217fa98d184aecdca', $widget$
{
  "formatVersion": 2,
  "key": "haku.lamp",
  "release": "1.1.0",
  "title": "Light",
  "inputs": {
    "light": {
      "capability": "light.control.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Light"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "lightbulb"
    }
  },
  "container": {
    "lit": {
      "bind": "light.isOn"
    },
    "litTint": {
      "bind": "light.warmth.kelvin"
    }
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
              "setting": "icon"
            }
          }
        ],
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "light.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "light.members.on"
                },
                {
                  "bind": "light.members.total"
                }
              ]
            }
          ]
        },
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
                  "setting": "icon"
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
                    "lines": 2,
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
                    "lines": 1,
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
                        },
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "light.members.on"
                                },
                                0
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "lt",
                              "args": [
                                {
                                  "bind": "light.members.on"
                                },
                                {
                                  "bind": "light.members.total"
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "light.members.on"
                        },
                        "of",
                        {
                          "bind": "light.members.total"
                        },
                        "on"
                      ],
                      "separator": " "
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
                        },
                        {
                          "op": "not",
                          "arg": {
                            "op": "and",
                            "args": [
                              {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "bind": "light.members.on"
                                  },
                                  0
                                ]
                              },
                              {
                                "op": "compare",
                                "cmp": "lt",
                                "args": [
                                  {
                                    "bind": "light.members.on"
                                  },
                                  {
                                    "bind": "light.members.total"
                                  }
                                ]
                              }
                            ]
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "light.level"
                          },
                          "style": "percent"
                        },
                        {
                          "op": "default",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "light.warmth.kelvin"
                              },
                              "style": "number",
                              "digits": 0,
                              "unit": "K"
                            },
                            {
                              "op": "match",
                              "value": {
                                "op": "and",
                                "args": [
                                  {
                                    "bind": "light.isOn"
                                  },
                                  {
                                    "bind": "light.supports.warmth"
                                  }
                                ]
                              },
                              "cases": {
                                "true": "Colour"
                              }
                            }
                          ]
                        }
                      ],
                      "separator": " · "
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
                          "op": "not",
                          "arg": {
                            "bind": "light.isOn"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Off"
                  }
                ]
              }
            ]
          }
        ],
        "contentLayout": "named",
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "light.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "light.members.on"
                },
                {
                  "bind": "light.members.total"
                }
              ]
            }
          ]
        },
        "input": "light",
        "action": "setPower",
        "value": {
          "bind": "light.isOn"
        }
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "slider",
        "axis": "vertical",
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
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
                "lines": 2,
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
                "lines": 1,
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
                    },
                    {
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "gt",
                          "args": [
                            {
                              "bind": "light.members.on"
                            },
                            0
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "lt",
                          "args": [
                            {
                              "bind": "light.members.on"
                            },
                            {
                              "bind": "light.members.total"
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "bind": "light.members.on"
                    },
                    "of",
                    {
                      "bind": "light.members.total"
                    },
                    "on"
                  ],
                  "separator": " "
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
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "light.members.on"
                              },
                              0
                            ]
                          },
                          {
                            "op": "compare",
                            "cmp": "lt",
                            "args": [
                              {
                                "bind": "light.members.on"
                              },
                              {
                                "bind": "light.members.total"
                              }
                            ]
                          }
                        ]
                      }
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "light.level"
                      },
                      "style": "percent"
                    },
                    {
                      "op": "default",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "light.warmth.kelvin"
                          },
                          "style": "number",
                          "digits": 0,
                          "unit": "K"
                        },
                        {
                          "op": "match",
                          "value": {
                            "op": "and",
                            "args": [
                              {
                                "bind": "light.isOn"
                              },
                              {
                                "bind": "light.supports.warmth"
                              }
                            ]
                          },
                          "cases": {
                            "true": "Colour"
                          }
                        }
                      ]
                    }
                  ],
                  "separator": " · "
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
                      "op": "not",
                      "arg": {
                        "bind": "light.isOn"
                      }
                    }
                  ]
                },
                "lines": 1,
                "text": "Off"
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
                  "setting": "icon"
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
                    "lines": 1,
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
                        },
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "light.members.on"
                                },
                                0
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "lt",
                              "args": [
                                {
                                  "bind": "light.members.on"
                                },
                                {
                                  "bind": "light.members.total"
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "light.members.on"
                        },
                        "of",
                        {
                          "bind": "light.members.total"
                        },
                        "on"
                      ],
                      "separator": " "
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
                        },
                        {
                          "op": "not",
                          "arg": {
                            "op": "and",
                            "args": [
                              {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "bind": "light.members.on"
                                  },
                                  0
                                ]
                              },
                              {
                                "op": "compare",
                                "cmp": "lt",
                                "args": [
                                  {
                                    "bind": "light.members.on"
                                  },
                                  {
                                    "bind": "light.members.total"
                                  }
                                ]
                              }
                            ]
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "light.level"
                          },
                          "style": "percent"
                        },
                        {
                          "op": "default",
                          "args": [
                            {
                              "op": "format",
                              "value": {
                                "bind": "light.warmth.kelvin"
                              },
                              "style": "number",
                              "digits": 0,
                              "unit": "K"
                            },
                            {
                              "op": "match",
                              "value": {
                                "op": "and",
                                "args": [
                                  {
                                    "bind": "light.isOn"
                                  },
                                  {
                                    "bind": "light.supports.warmth"
                                  }
                                ]
                              },
                              "cases": {
                                "true": "Colour"
                              }
                            }
                          ]
                        }
                      ],
                      "separator": " · "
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
                          "op": "not",
                          "arg": {
                            "bind": "light.isOn"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Off"
                  }
                ]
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
            "type": "icon",
            "icon": {
              "setting": "icon"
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
                "lines": 2,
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
                "lines": 1,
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
                    },
                    {
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "gt",
                          "args": [
                            {
                              "bind": "light.members.on"
                            },
                            0
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "lt",
                          "args": [
                            {
                              "bind": "light.members.on"
                            },
                            {
                              "bind": "light.members.total"
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "bind": "light.members.on"
                    },
                    "of",
                    {
                      "bind": "light.members.total"
                    },
                    "on"
                  ],
                  "separator": " "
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
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "light.members.on"
                              },
                              0
                            ]
                          },
                          {
                            "op": "compare",
                            "cmp": "lt",
                            "args": [
                              {
                                "bind": "light.members.on"
                              },
                              {
                                "bind": "light.members.total"
                              }
                            ]
                          }
                        ]
                      }
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "light.level"
                      },
                      "style": "percent"
                    },
                    {
                      "op": "default",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "light.warmth.kelvin"
                          },
                          "style": "number",
                          "digits": 0,
                          "unit": "K"
                        },
                        {
                          "op": "match",
                          "value": {
                            "op": "and",
                            "args": [
                              {
                                "bind": "light.isOn"
                              },
                              {
                                "bind": "light.supports.warmth"
                              }
                            ]
                          },
                          "cases": {
                            "true": "Colour"
                          }
                        }
                      ]
                    }
                  ],
                  "separator": " · "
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
                      "op": "not",
                      "arg": {
                        "bind": "light.isOn"
                      }
                    }
                  ]
                },
                "lines": 1,
                "text": "Off"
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
    }
  ],
  "drawer": {
    "sections": [
      {
        "rows": [
          {
            "kind": "toggle",
            "label": "Power",
            "input": "light",
            "action": "setPower",
            "value": {
              "bind": "light.isOn"
            },
            "icon": "lightbulb"
          },
          {
            "kind": "level",
            "label": "Brightness",
            "input": "light",
            "action": "setLevel",
            "value": {
              "bind": "light.level"
            },
            "min": 0,
            "max": 100,
            "step": 1,
            "unit": "%",
            "when": {
              "bind": "light.supports.level"
            }
          },
          {
            "kind": "level",
            "label": "Warmth",
            "input": "light",
            "action": "setWarmth",
            "value": {
              "bind": "light.warmth.kelvin"
            },
            "min": 1000,
            "max": 12000,
            "step": 50,
            "unit": " K",
            "gradient": "warmth",
            "limits": {
              "min": {
                "bind": "light.warmth.min"
              },
              "max": {
                "bind": "light.warmth.max"
              }
            },
            "when": {
              "bind": "light.supports.warmth"
            }
          }
        ]
      },
      {
        "label": "Effect",
        "rows": [
          {
            "kind": "choice",
            "label": "Effect",
            "input": "light",
            "action": "setEffect",
            "value": {
              "bind": "light.effect"
            },
            "options": {
              "bind": "light.effects"
            }
          }
        ],
        "when": {
          "bind": "light.supports.effect"
        }
      },
      {
        "label": "Lights",
        "rows": [
          {
            "kind": "toggles",
            "label": "Lights",
            "input": "light",
            "action": "setMemberPower",
            "items": {
              "bind": "light.members.items"
            },
            "itemLabel": {
              "bind": "item.label"
            },
            "value": {
              "bind": "item.isOn"
            },
            "args": {
              "member": {
                "bind": "item.key"
              }
            }
          }
        ]
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '14559fa5-c40d-4597-8365-130d00b6a592' WHERE id = '20dbae79-7f15-4894-af85-98a561206db0';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', '3.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', '2faac06c-1986-457f-9d1d-a7ba49567f5e', '3.2.0', '49e39dd5cafe3740d4554cd3a4843d0f6b3277b65302e2868978ea360438f237', $widget$
{
  "formatVersion": 2,
  "key": "haku.light",
  "release": "3.2.0",
  "title": "Light",
  "inputs": {
    "light": {
      "capability": "light.power.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Light"
    },
    "showLevelMeter": {
      "kind": "toggle",
      "label": "Show level meter",
      "default": true
    }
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
              "name": "lightbulb"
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
                  "name": "lightbulb"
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
              "name": "lightbulb"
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
                  "name": "lightbulb"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '2faac06c-1986-457f-9d1d-a7ba49567f5e' WHERE id = '70279dd1-697d-4d90-a96c-ae7ed2921e64';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '4.6.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '70c15504-0322-4f1d-b7ad-007db6c98fa8', '4.6.0', '7e06d7c9b3928f0474317643f6f781b6edc739ee9361bc18ffe38dc596927592', $widget$
{
  "formatVersion": 2,
  "key": "haku.media",
  "release": "4.6.0",
  "title": "Media",
  "inputs": {
    "media": {
      "capability": "media.playback.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Now playing"
    },
    "powerButton": {
      "kind": "toggle",
      "label": "Power button",
      "default": false
    },
    "sourceLabel": {
      "kind": "toggle",
      "label": "Playing from",
      "default": false
    }
  },
  "palette": {
    "media": {
      "light": "#3f4b58",
      "dark": "#3f4b58"
    }
  },
  "container": {
    "background": {
      "kind": "color",
      "color": {
        "bind": "media.artwork"
      },
      "fallback": {
        "palette": "media"
      },
      "when": {
        "op": "not",
        "arg": {
          "op": "compare",
          "cmp": "eq",
          "args": [
            {
              "bind": "media.state"
            },
            "idle"
          ]
        }
      }
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 1.5,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "id": "thumbnail-row",
            "gap": 3.5,
            "align": "stretch",
            "children": [
              {
                "type": "image",
                "fit": "fill",
                "source": {
                  "bind": "media.artwork"
                }
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "grow": true,
                "align": "stretch",
                "children": [
                  {
                    "type": "spacer"
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 0,
                    "justify": "center",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 0,
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "play_arrow"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.play"
                                },
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.state"
                                      },
                                      "playing"
                                    ]
                                  }
                                }
                              ]
                            },
                            "input": "media",
                            "action": "play"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "pause"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.pause"
                                },
                                {
                                  "op": "compare",
                                  "cmp": "eq",
                                  "args": [
                                    {
                                      "bind": "media.state"
                                    },
                                    "playing"
                                  ]
                                }
                              ]
                            },
                            "input": "media",
                            "action": "pause"
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "spacer"
                  },
                  {
                    "type": "spacer"
                  },
                  {
                    "type": "spacer"
                  }
                ]
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "vertical",
            "id": "track-details",
            "gap": 0,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "overflow": "marquee",
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "bind": "media.title"
                    },
                    "Nothing playing"
                  ]
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "overflow": "marquee",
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
                "lines": 1,
                "overflow": "marquee",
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
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "media.state"
                          },
                          "idle"
                        ]
                      }
                    },
                    {
                      "bind": "media.artist"
                    }
                  ]
                },
                "text": {
                  "bind": "media.artist"
                }
              }
            ]
          },
          {
            "type": "progress",
            "at": {
              "bind": "media.positionAt"
            },
            "running": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "media.state"
                },
                "playing"
              ]
            },
            "showTimes": false,
            "placeholder": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.state"
                    },
                    "idle"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.position"
                    },
                    null
                  ]
                },
                {
                  "op": "not",
                  "arg": {
                    "bind": "media.duration"
                  }
                }
              ]
            },
            "position": {
              "bind": "media.position"
            },
            "duration": {
              "bind": "media.duration"
            }
          }
        ]
      }
    },
    {
      "footprint": "4x1",
      "padding": 2.5,
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 3,
        "children": [
          {
            "type": "image",
            "fit": "fill",
            "source": {
              "bind": "media.artwork"
            }
          },
          {
            "type": "stack",
            "axis": "vertical",
            "id": "track-details",
            "gap": 0,
            "grow": true,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "overflow": "marquee",
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "bind": "media.title"
                    },
                    "Nothing playing"
                  ]
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "overflow": "marquee",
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
                "lines": 1,
                "overflow": "marquee",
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
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "bind": "media.state"
                          },
                          "idle"
                        ]
                      }
                    },
                    {
                      "bind": "media.artist"
                    }
                  ]
                },
                "text": {
                  "bind": "media.artist"
                }
              }
            ]
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "id": "compact-transport",
            "gap": 0,
            "justify": "end",
            "inset": 3,
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 0,
                "children": [
                  {
                    "type": "button",
                    "icon": {
                      "name": "play_arrow"
                    },
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "bind": "media.supports.play"
                        },
                        {
                          "op": "not",
                          "arg": {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "media.state"
                              },
                              "playing"
                            ]
                          }
                        }
                      ]
                    },
                    "input": "media",
                    "action": "play"
                  },
                  {
                    "type": "button",
                    "icon": {
                      "name": "pause"
                    },
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "bind": "media.supports.pause"
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "playing"
                          ]
                        }
                      ]
                    },
                    "input": "media",
                    "action": "pause"
                  }
                ]
              },
              {
                "type": "button",
                "icon": {
                  "name": "skip_next"
                },
                "when": {
                  "bind": "media.supports.next"
                },
                "disabled": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.state"
                    },
                    "idle"
                  ]
                },
                "input": "media",
                "action": "next"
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
        "axis": "horizontal",
        "gap": 3.5,
        "align": "stretch",
        "children": [
          {
            "type": "image",
            "fit": "fill",
            "source": {
              "bind": "media.artwork"
            }
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "align": "stretch",
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 1,
                "align": "start",
                "children": [
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "id": "track-details",
                    "gap": 0,
                    "grow": true,
                    "children": [
                      {
                        "type": "text",
                        "role": "title",
                        "lines": 1,
                        "overflow": "marquee",
                        "text": {
                          "op": "default",
                          "args": [
                            {
                              "bind": "media.title"
                            },
                            "Nothing playing"
                          ]
                        }
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "overflow": "marquee",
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
                        "lines": 1,
                        "overflow": "marquee",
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
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.state"
                                  },
                                  "idle"
                                ]
                              }
                            },
                            {
                              "bind": "media.artist"
                            }
                          ]
                        },
                        "text": {
                          "bind": "media.artist"
                        }
                      }
                    ]
                  },
                  {
                    "type": "more",
                    "id": "more"
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 0,
                "justify": "center",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "transport",
                    "gap": 0,
                    "justify": "between",
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "skip_previous"
                        },
                        "when": {
                          "bind": "media.supports.previous"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "previous"
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 0,
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "play_arrow"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.play"
                                },
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.state"
                                      },
                                      "playing"
                                    ]
                                  }
                                }
                              ]
                            },
                            "input": "media",
                            "action": "play"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "pause"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.pause"
                                },
                                {
                                  "op": "compare",
                                  "cmp": "eq",
                                  "args": [
                                    {
                                      "bind": "media.state"
                                    },
                                    "playing"
                                  ]
                                }
                              ]
                            },
                            "input": "media",
                            "action": "pause"
                          }
                        ]
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "skip_next"
                        },
                        "when": {
                          "bind": "media.supports.next"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "next"
                      }
                    ]
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "progress",
                "at": {
                  "bind": "media.positionAt"
                },
                "running": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.state"
                    },
                    "playing"
                  ]
                },
                "showTimes": false,
                "placeholder": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.state"
                        },
                        "idle"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.position"
                        },
                        null
                      ]
                    },
                    {
                      "op": "not",
                      "arg": {
                        "bind": "media.duration"
                      }
                    }
                  ]
                },
                "position": {
                  "bind": "media.position"
                },
                "duration": {
                  "bind": "media.duration"
                }
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x4",
      "padding": 4,
      "background": {
        "kind": "image",
        "source": {
          "bind": "media.artwork"
        },
        "scrim": "edges",
        "when": {
          "op": "not",
          "arg": {
            "op": "compare",
            "cmp": "eq",
            "args": [
              {
                "bind": "media.state"
              },
              "idle"
            ]
          }
        }
      },
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 0,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "start",
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "id": "heading",
                "gap": 0.5,
                "grow": true,
                "children": [
                  {
                    "type": "text",
                    "role": "title",
                    "lines": 1,
                    "overflow": "marquee",
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "op": "default",
                          "args": [
                            {
                              "bind": "media.title"
                            },
                            "Nothing playing"
                          ]
                        },
                        {
                          "bind": "media.artist"
                        }
                      ],
                      "separator": " — "
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "overflow": "marquee",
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
                    "lines": 1,
                    "overflow": "marquee",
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
                          "bind": "setting.sourceLabel"
                        }
                      ]
                    },
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "setting.label"
                        },
                        {
                          "op": "default",
                          "args": [
                            {
                              "bind": "media.app"
                            },
                            {
                              "bind": "media.source"
                            }
                          ]
                        }
                      ],
                      "separator": " · "
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "overflow": "marquee",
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
                            "bind": "setting.sourceLabel"
                          }
                        }
                      ]
                    },
                    "text": {
                      "bind": "setting.label"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "horizontal",
                "id": "corner",
                "gap": 0,
                "children": [
                  {
                    "type": "button",
                    "icon": {
                      "name": "power_settings_new"
                    },
                    "color": "secondary",
                    "args": {
                      "isOn": {
                        "op": "not",
                        "arg": {
                          "bind": "media.isOn"
                        }
                      }
                    },
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "bind": "setting.powerButton"
                        },
                        {
                          "bind": "media.supports.setPower"
                        }
                      ]
                    },
                    "input": "media",
                    "action": "setPower"
                  },
                  {
                    "type": "more",
                    "id": "more"
                  }
                ]
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 7.5,
            "align": "stretch",
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "id": "player-controls",
                "gap": 1,
                "justify": "center",
                "inset": 2,
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "shuffle",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.shuffle"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "tertiary",
                        "args": {
                          "shuffle": true
                        },
                        "when": {
                          "op": "not",
                          "arg": {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "media.shuffle"
                              },
                              true
                            ]
                          }
                        },
                        "input": "media",
                        "action": "setShuffle"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "accent",
                        "args": {
                          "shuffle": false
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.shuffle"
                            },
                            true
                          ]
                        },
                        "input": "media",
                        "action": "setShuffle"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "transport",
                    "gap": 0,
                    "justify": "between",
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "skip_previous"
                        },
                        "when": {
                          "bind": "media.supports.previous"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "previous"
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 0,
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "play_arrow"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.play"
                                },
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.state"
                                      },
                                      "playing"
                                    ]
                                  }
                                }
                              ]
                            },
                            "input": "media",
                            "action": "play"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "pause"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.pause"
                                },
                                {
                                  "op": "compare",
                                  "cmp": "eq",
                                  "args": [
                                    {
                                      "bind": "media.state"
                                    },
                                    "playing"
                                  ]
                                }
                              ]
                            },
                            "input": "media",
                            "action": "pause"
                          }
                        ]
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "skip_next"
                        },
                        "when": {
                          "bind": "media.supports.next"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "next"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "repeat",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.repeat"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "tertiary",
                        "args": {
                          "repeat": "all"
                        },
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "all"
                                ]
                              }
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "one"
                                ]
                              }
                            }
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "one"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "all"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat_one"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "off"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "one"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      }
                    ]
                  }
                ]
              },
              {
                "type": "progress",
                "at": {
                  "bind": "media.positionAt"
                },
                "running": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.state"
                    },
                    "playing"
                  ]
                },
                "showTimes": true,
                "placeholder": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.state"
                        },
                        "idle"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.position"
                        },
                        null
                      ]
                    },
                    {
                      "op": "not",
                      "arg": {
                        "bind": "media.duration"
                      }
                    }
                  ]
                },
                "input": "media",
                "seek": "seek",
                "seekable": {
                  "bind": "media.supports.seek"
                },
                "position": {
                  "bind": "media.position"
                },
                "duration": {
                  "bind": "media.duration"
                }
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "6x3",
      "padding": 5,
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 4,
        "align": "stretch",
        "children": [
          {
            "type": "image",
            "fit": "fill",
            "source": {
              "bind": "media.artwork"
            }
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "align": "stretch",
            "grow": true,
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 6,
                "align": "stretch",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 2,
                    "align": "start",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "id": "heading",
                        "gap": 0.5,
                        "grow": true,
                        "children": [
                          {
                            "type": "text",
                            "role": "title",
                            "lines": 1,
                            "overflow": "marquee",
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.title"
                                    },
                                    "Nothing playing"
                                  ]
                                },
                                {
                                  "bind": "media.artist"
                                }
                              ],
                              "separator": " — "
                            }
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "overflow": "marquee",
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
                            "lines": 1,
                            "overflow": "marquee",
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
                                  "bind": "setting.sourceLabel"
                                }
                              ]
                            },
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "bind": "setting.label"
                                },
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.app"
                                    },
                                    {
                                      "bind": "media.source"
                                    }
                                  ]
                                }
                              ],
                              "separator": " · "
                            }
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "overflow": "marquee",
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
                                    "bind": "setting.sourceLabel"
                                  }
                                }
                              ]
                            },
                            "text": {
                              "bind": "setting.label"
                            }
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "corner",
                        "gap": 0,
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "power_settings_new"
                            },
                            "color": "secondary",
                            "args": {
                              "isOn": {
                                "op": "not",
                                "arg": {
                                  "bind": "media.isOn"
                                }
                              }
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "setting.powerButton"
                                },
                                {
                                  "bind": "media.supports.setPower"
                                }
                              ]
                            },
                            "input": "media",
                            "action": "setPower"
                          },
                          {
                            "type": "more",
                            "id": "more"
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "progress",
                    "at": {
                      "bind": "media.positionAt"
                    },
                    "running": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.state"
                        },
                        "playing"
                      ]
                    },
                    "showTimes": true,
                    "placeholder": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "media.duration"
                          }
                        }
                      ]
                    },
                    "input": "media",
                    "seek": "seek",
                    "seekable": {
                      "bind": "media.supports.seek"
                    },
                    "position": {
                      "bind": "media.position"
                    },
                    "duration": {
                      "bind": "media.duration"
                    }
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "stack",
                "axis": "horizontal",
                "id": "player-controls",
                "gap": 1,
                "justify": "center",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "shuffle",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.shuffle"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "tertiary",
                        "args": {
                          "shuffle": true
                        },
                        "when": {
                          "op": "not",
                          "arg": {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "media.shuffle"
                              },
                              true
                            ]
                          }
                        },
                        "input": "media",
                        "action": "setShuffle"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "accent",
                        "args": {
                          "shuffle": false
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.shuffle"
                            },
                            true
                          ]
                        },
                        "input": "media",
                        "action": "setShuffle"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "transport",
                    "gap": 0,
                    "justify": "between",
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "skip_previous"
                        },
                        "when": {
                          "bind": "media.supports.previous"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "previous"
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 0,
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "play_arrow"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.play"
                                },
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.state"
                                      },
                                      "playing"
                                    ]
                                  }
                                }
                              ]
                            },
                            "input": "media",
                            "action": "play"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "pause"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "media.supports.pause"
                                },
                                {
                                  "op": "compare",
                                  "cmp": "eq",
                                  "args": [
                                    {
                                      "bind": "media.state"
                                    },
                                    "playing"
                                  ]
                                }
                              ]
                            },
                            "input": "media",
                            "action": "pause"
                          }
                        ]
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "skip_next"
                        },
                        "when": {
                          "bind": "media.supports.next"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "next"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "repeat",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.repeat"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "tertiary",
                        "args": {
                          "repeat": "all"
                        },
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "all"
                                ]
                              }
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "one"
                                ]
                              }
                            }
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "one"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "all"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat_one"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "off"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "one"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      }
                    ]
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "spacer"
              },
              {
                "type": "slider",
                "id": "volume",
                "presentation": "groove",
                "icons": {
                  "low": {
                    "name": "volume_down"
                  },
                  "high": {
                    "name": "volume_up"
                  }
                },
                "when": {
                  "bind": "media.supports.setVolume"
                },
                "input": "media",
                "action": "setVolume",
                "value": {
                  "bind": "media.volume"
                },
                "min": 0,
                "max": 100,
                "step": 1
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x6",
      "padding": 5,
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3.5,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "vertical",
            "id": "cover",
            "gap": 0,
            "grow": true,
            "children": [
              {
                "type": "image",
                "fit": "fill",
                "aspect": "square",
                "source": {
                  "bind": "media.artwork"
                }
              }
            ]
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 3.5,
            "align": "stretch",
            "inset": 1,
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 5,
                "align": "stretch",
                "children": [
                  {
                    "type": "overlay",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "id": "heading",
                        "gap": 0.5,
                        "align": "center",
                        "inset": 8,
                        "children": [
                          {
                            "type": "text",
                            "role": "title",
                            "lines": 1,
                            "overflow": "marquee",
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.title"
                                    },
                                    "Nothing playing"
                                  ]
                                },
                                {
                                  "bind": "media.artist"
                                }
                              ],
                              "separator": " — "
                            }
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "overflow": "marquee",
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
                            "lines": 1,
                            "overflow": "marquee",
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
                                  "bind": "setting.sourceLabel"
                                }
                              ]
                            },
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "bind": "setting.label"
                                },
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.app"
                                    },
                                    {
                                      "bind": "media.source"
                                    }
                                  ]
                                }
                              ],
                              "separator": " · "
                            }
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "overflow": "marquee",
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
                                    "bind": "setting.sourceLabel"
                                  }
                                }
                              ]
                            },
                            "text": {
                              "bind": "setting.label"
                            }
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "flank",
                        "gap": 0,
                        "align": "start",
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "power_settings_new"
                            },
                            "color": "secondary",
                            "args": {
                              "isOn": {
                                "op": "not",
                                "arg": {
                                  "bind": "media.isOn"
                                }
                              }
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "bind": "setting.powerButton"
                                },
                                {
                                  "bind": "media.supports.setPower"
                                }
                              ]
                            },
                            "input": "media",
                            "action": "setPower"
                          },
                          {
                            "type": "spacer"
                          },
                          {
                            "type": "more",
                            "id": "more"
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "progress",
                    "at": {
                      "bind": "media.positionAt"
                    },
                    "running": {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.state"
                        },
                        "playing"
                      ]
                    },
                    "showTimes": true,
                    "placeholder": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "media.duration"
                          }
                        }
                      ]
                    },
                    "input": "media",
                    "seek": "seek",
                    "seekable": {
                      "bind": "media.supports.seek"
                    },
                    "position": {
                      "bind": "media.position"
                    },
                    "duration": {
                      "bind": "media.duration"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 6,
                "align": "stretch",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "player-controls",
                    "gap": 1,
                    "justify": "center",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "shuffle",
                        "gap": 0,
                        "when": {
                          "bind": "media.supports.shuffle"
                        },
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "shuffle"
                            },
                            "color": "tertiary",
                            "args": {
                              "shuffle": true
                            },
                            "when": {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.shuffle"
                                  },
                                  true
                                ]
                              }
                            },
                            "input": "media",
                            "action": "setShuffle"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "shuffle"
                            },
                            "color": "accent",
                            "args": {
                              "shuffle": false
                            },
                            "when": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.shuffle"
                                },
                                true
                              ]
                            },
                            "input": "media",
                            "action": "setShuffle"
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "transport",
                        "gap": 0,
                        "justify": "between",
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "skip_previous"
                            },
                            "when": {
                              "bind": "media.supports.previous"
                            },
                            "disabled": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.state"
                                },
                                "idle"
                              ]
                            },
                            "input": "media",
                            "action": "previous"
                          },
                          {
                            "type": "stack",
                            "axis": "horizontal",
                            "gap": 0,
                            "children": [
                              {
                                "type": "button",
                                "icon": {
                                  "name": "play_arrow"
                                },
                                "when": {
                                  "op": "and",
                                  "args": [
                                    {
                                      "bind": "media.supports.play"
                                    },
                                    {
                                      "op": "not",
                                      "arg": {
                                        "op": "compare",
                                        "cmp": "eq",
                                        "args": [
                                          {
                                            "bind": "media.state"
                                          },
                                          "playing"
                                        ]
                                      }
                                    }
                                  ]
                                },
                                "input": "media",
                                "action": "play"
                              },
                              {
                                "type": "button",
                                "icon": {
                                  "name": "pause"
                                },
                                "when": {
                                  "op": "and",
                                  "args": [
                                    {
                                      "bind": "media.supports.pause"
                                    },
                                    {
                                      "op": "compare",
                                      "cmp": "eq",
                                      "args": [
                                        {
                                          "bind": "media.state"
                                        },
                                        "playing"
                                      ]
                                    }
                                  ]
                                },
                                "input": "media",
                                "action": "pause"
                              }
                            ]
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "skip_next"
                            },
                            "when": {
                              "bind": "media.supports.next"
                            },
                            "disabled": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.state"
                                },
                                "idle"
                              ]
                            },
                            "input": "media",
                            "action": "next"
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "repeat",
                        "gap": 0,
                        "when": {
                          "bind": "media.supports.repeat"
                        },
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "repeat"
                            },
                            "color": "tertiary",
                            "args": {
                              "repeat": "all"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.repeat"
                                      },
                                      "all"
                                    ]
                                  }
                                },
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.repeat"
                                      },
                                      "one"
                                    ]
                                  }
                                }
                              ]
                            },
                            "input": "media",
                            "action": "setRepeat"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "repeat"
                            },
                            "color": "accent",
                            "args": {
                              "repeat": "one"
                            },
                            "when": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.repeat"
                                },
                                "all"
                              ]
                            },
                            "input": "media",
                            "action": "setRepeat"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "repeat_one"
                            },
                            "color": "accent",
                            "args": {
                              "repeat": "off"
                            },
                            "when": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.repeat"
                                },
                                "one"
                              ]
                            },
                            "input": "media",
                            "action": "setRepeat"
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "slider",
                    "id": "volume",
                    "presentation": "groove",
                    "icons": {
                      "low": {
                        "name": "volume_down"
                      },
                      "high": {
                        "name": "volume_up"
                      }
                    },
                    "when": {
                      "bind": "media.supports.setVolume"
                    },
                    "input": "media",
                    "action": "setVolume",
                    "value": {
                      "bind": "media.volume"
                    },
                    "min": 0,
                    "max": 100,
                    "step": 1
                  }
                ]
              }
            ]
          }
        ]
      }
    }
  ],
  "drawer": {
    "sections": [
      {
        "rows": [
          {
            "kind": "toggle",
            "label": "Power",
            "input": "media",
            "action": "setPower",
            "value": {
              "bind": "media.isOn"
            },
            "when": {
              "bind": "media.supports.setPower"
            }
          },
          {
            "kind": "level",
            "label": "Volume",
            "input": "media",
            "action": "setVolume",
            "value": {
              "bind": "media.volume"
            },
            "min": 0,
            "max": 100,
            "step": 1,
            "unit": "%",
            "when": {
              "bind": "media.supports.setVolume"
            }
          }
        ]
      },
      {
        "label": "Source",
        "rows": [
          {
            "kind": "choice",
            "label": "Source",
            "input": "media",
            "action": "setSource",
            "value": {
              "bind": "media.source"
            },
            "options": {
              "bind": "media.sources"
            }
          }
        ],
        "when": {
          "bind": "media.supports.source"
        }
      },
      {
        "rows": [
          {
            "kind": "toggle",
            "label": "Shuffle",
            "input": "media",
            "action": "setShuffle",
            "value": {
              "bind": "media.shuffle"
            },
            "icon": "shuffle"
          }
        ],
        "when": {
          "bind": "media.supports.shuffle"
        }
      },
      {
        "label": "Repeat",
        "rows": [
          {
            "kind": "choice",
            "label": "Repeat",
            "input": "media",
            "action": "setRepeat",
            "value": {
              "bind": "media.repeat"
            },
            "options": {
              "bind": "media.repeatModes"
            },
            "labels": {
              "off": "Off",
              "all": "All",
              "one": "One"
            },
            "icons": {
              "off": "repeat",
              "all": "repeat",
              "one": "repeat_one"
            }
          }
        ],
        "when": {
          "bind": "media.supports.repeat"
        }
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '70c15504-0322-4f1d-b7ad-007db6c98fa8' WHERE id = 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661', '1.3.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661', 'c7282d5c-5f39-4c5e-8bdf-4afb64a12b40', '1.3.0', '4d0d93af629d373ef4701e5660c19a6856f5c22de5ed6f6559c32ac592f685f2', $widget$
{
  "formatVersion": 2,
  "key": "haku.readout",
  "release": "1.3.0",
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
      "default": "speed"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'c7282d5c-5f39-4c5e-8bdf-4afb64a12b40' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621', '1.3.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621', 'f476edf4-0d43-4278-bcb8-9cffbbc27d87', '1.3.0', '7b61b7c1d44ddafbcb5552f1caafbb188652ac03279c9fcac5efec79b6b92d3f', $widget$
{
  "formatVersion": 2,
  "key": "haku.slider",
  "release": "1.3.0",
  "title": "Slider",
  "inputs": {
    "control": {
      "capability": "control.level.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Slider"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "lightbulb"
    }
  },
  "layouts": [
    {
      "footprint": "1x2",
      "root": {
        "type": "slider",
        "axis": "vertical",
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
            }
          },
          {
            "type": "value",
            "role": "title",
            "transition": "numberRoll",
            "when": {
              "bind": "control.level"
            },
            "value": {
              "op": "format",
              "value": {
                "bind": "control.level"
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
                "bind": "control.level"
              }
            },
            "value": "Off"
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "control.isOn"
          }
        },
        "input": "control",
        "action": "setLevel",
        "value": {
          "bind": "control.level"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    },
    {
      "footprint": "2x1",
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
                  "setting": "icon"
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
                    "lines": 2,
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
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "control.level"
                          },
                          "style": "percent"
                        },
                        "Off"
                      ]
                    },
                    "when": {
                      "op": "not",
                      "arg": {
                        "bind": "status"
                      }
                    }
                  }
                ]
              }
            ]
          }
        ],
        "contentLayout": "named",
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "control.isOn"
          }
        },
        "input": "control",
        "action": "setLevel",
        "value": {
          "bind": "control.level"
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
                "lines": 2,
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
              "bind": "control.level"
            },
            "value": {
              "op": "default",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "control.level"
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
                "bind": "control.level"
              }
            },
            "value": "Off"
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "control.isOn"
          }
        },
        "input": "control",
        "action": "setLevel",
        "value": {
          "bind": "control.level"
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
                  "setting": "icon"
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
                  "bind": "control.level"
                },
                "role": "title",
                "value": {
                  "op": "default",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "control.level"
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
                    "bind": "control.level"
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
            "bind": "control.isOn"
          }
        },
        "input": "control",
        "action": "setLevel",
        "value": {
          "bind": "control.level"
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
              "bind": "control.level"
            },
            "value": {
              "op": "default",
              "args": [
                {
                  "op": "format",
                  "value": {
                    "bind": "control.level"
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
                "bind": "control.level"
              }
            },
            "value": "Off"
          }
        ],
        "tap": {
          "action": "setPower",
          "value": {
            "bind": "control.isOn"
          }
        },
        "input": "control",
        "action": "setLevel",
        "value": {
          "bind": "control.level"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    }
  ],
  "drawer": {
    "sections": [
      {
        "label": "Members",
        "rows": [
          {
            "kind": "toggles",
            "label": "Members",
            "input": "control",
            "action": "setMemberPower",
            "items": {
              "bind": "control.members.items"
            },
            "itemLabel": {
              "bind": "item.label"
            },
            "value": {
              "bind": "item.isOn"
            },
            "args": {
              "member": {
                "bind": "item.key"
              }
            }
          }
        ]
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'f476edf4-0d43-4278-bcb8-9cffbbc27d87' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('ed58c662-09df-46e2-8b07-b24659644a6c', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('ed58c662-09df-46e2-8b07-b24659644a6c', '26b25927-9732-4829-83ca-64cb78522e7a', '1.1.0', '32b5cd2b6ed23c554282059744424767e4cee507dbe99187edf8ac08220fb068', $widget$
{
  "formatVersion": 2,
  "key": "haku.status",
  "release": "1.1.0",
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
      "default": "monitoring"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '26b25927-9732-4829-83ca-64cb78522e7a' WHERE id = 'ed58c662-09df-46e2-8b07-b24659644a6c';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601', '1.3.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601', '95a5bd13-6946-4cdf-af26-f7c021394e19', '1.3.0', '2612e23f194537ffbf0b4e3ff2f9e3c45b02e8d6acd4db1b456aa099de067ff6', $widget$
{
  "formatVersion": 2,
  "key": "haku.switch",
  "release": "1.3.0",
  "title": "Switch",
  "inputs": {
    "control": {
      "capability": "control.power.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Switch"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "power_settings_new"
    }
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
              "setting": "icon"
            }
          }
        ],
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                {
                  "bind": "control.members.total"
                }
              ]
            }
          ]
        },
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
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
                  "setting": "icon"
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
                    "lines": 2,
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
                          "op": "and",
                          "args": [
                            {
                              "bind": "control.isOn"
                            },
                            {
                              "op": "and",
                              "args": [
                                {
                                  "op": "compare",
                                  "cmp": "gt",
                                  "args": [
                                    {
                                      "bind": "control.members.on"
                                    },
                                    0
                                  ]
                                },
                                {
                                  "op": "compare",
                                  "cmp": "lt",
                                  "args": [
                                    {
                                      "bind": "control.members.on"
                                    },
                                    {
                                      "bind": "control.members.total"
                                    }
                                  ]
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "control.members.on"
                        },
                        "of",
                        {
                          "bind": "control.members.total"
                        },
                        "on"
                      ],
                      "separator": " "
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
                          "op": "and",
                          "args": [
                            {
                              "bind": "control.isOn"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "and",
                                "args": [
                                  {
                                    "op": "compare",
                                    "cmp": "gt",
                                    "args": [
                                      {
                                        "bind": "control.members.on"
                                      },
                                      0
                                    ]
                                  },
                                  {
                                    "op": "compare",
                                    "cmp": "lt",
                                    "args": [
                                      {
                                        "bind": "control.members.on"
                                      },
                                      {
                                        "bind": "control.members.total"
                                      }
                                    ]
                                  }
                                ]
                              }
                            }
                          ]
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
                            "bind": "control.isOn"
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
        "contentLayout": "named",
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                {
                  "bind": "control.members.total"
                }
              ]
            }
          ]
        },
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
        }
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "toggle",
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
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
                "lines": 2,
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
                      "op": "and",
                      "args": [
                        {
                          "bind": "control.isOn"
                        },
                        {
                          "op": "and",
                          "args": [
                            {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "control.members.on"
                                },
                                0
                              ]
                            },
                            {
                              "op": "compare",
                              "cmp": "lt",
                              "args": [
                                {
                                  "bind": "control.members.on"
                                },
                                {
                                  "bind": "control.members.total"
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "bind": "control.members.on"
                    },
                    "of",
                    {
                      "bind": "control.members.total"
                    },
                    "on"
                  ],
                  "separator": " "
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
                      "op": "and",
                      "args": [
                        {
                          "bind": "control.isOn"
                        },
                        {
                          "op": "not",
                          "arg": {
                            "op": "and",
                            "args": [
                              {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "bind": "control.members.on"
                                  },
                                  0
                                ]
                              },
                              {
                                "op": "compare",
                                "cmp": "lt",
                                "args": [
                                  {
                                    "bind": "control.members.on"
                                  },
                                  {
                                    "bind": "control.members.total"
                                  }
                                ]
                              }
                            ]
                          }
                        }
                      ]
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
                        "bind": "control.isOn"
                      }
                    }
                  ]
                },
                "text": "Off"
              }
            ]
          }
        ],
        "mixed": {
          "op": "and",
          "args": [
            {
              "op": "compare",
              "cmp": "gt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                0
              ]
            },
            {
              "op": "compare",
              "cmp": "lt",
              "args": [
                {
                  "bind": "control.members.on"
                },
                {
                  "bind": "control.members.total"
                }
              ]
            }
          ]
        },
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
        }
      }
    }
  ],
  "drawer": {
    "sections": [
      {
        "label": "Members",
        "rows": [
          {
            "kind": "toggles",
            "label": "Members",
            "input": "control",
            "action": "setMemberPower",
            "items": {
              "bind": "control.members.items"
            },
            "itemLabel": {
              "bind": "item.label"
            },
            "value": {
              "bind": "item.isOn"
            },
            "args": {
              "member": {
                "bind": "item.key"
              }
            }
          }
        ]
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '95a5bd13-6946-4cdf-af26-f7c021394e19' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('5d56a140-83ce-473f-aac4-ccc9d1d4c478', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('5d56a140-83ce-473f-aac4-ccc9d1d4c478', 'd3f8203e-0c6c-4761-b916-7435932ff64a', '1.1.0', '931c0394bf7cb3ad53944c4234af2200c39a999acecbccc85b73d584e5c21e78', $widget$
{
  "formatVersion": 2,
  "key": "haku.warmth",
  "release": "1.1.0",
  "title": "Warmth",
  "inputs": {
    "light": {
      "capability": "light.warmth.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Warmth"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "sunny"
    }
  },
  "layouts": [
    {
      "footprint": "4x1",
      "root": {
        "type": "slider",
        "axis": "horizontal",
        "gradient": "warmth",
        "limits": {
          "min": {
            "bind": "light.min"
          },
          "max": {
            "bind": "light.max"
          }
        },
        "content": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "children": [
              {
                "type": "icon",
                "icon": {
                  "setting": "icon"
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
                    "lines": 1,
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
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "light.kelvin"
                          },
                          "style": "number",
                          "digits": 0,
                          "unit": "K"
                        },
                        "Colour"
                      ]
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
                          "op": "not",
                          "arg": {
                            "bind": "light.isOn"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Off"
                  }
                ]
              }
            ]
          }
        ],
        "input": "light",
        "action": "setWarmth",
        "value": {
          "bind": "light.kelvin"
        },
        "min": 1000,
        "max": 12000,
        "step": 50
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "slider",
        "axis": "horizontal",
        "gradient": "warmth",
        "limits": {
          "min": {
            "bind": "light.min"
          },
          "max": {
            "bind": "light.max"
          }
        },
        "content": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "children": [
              {
                "type": "icon",
                "icon": {
                  "setting": "icon"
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
                    "lines": 2,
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
                    "lines": 1,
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
                    "lines": 1,
                    "text": {
                      "op": "default",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "light.kelvin"
                          },
                          "style": "number",
                          "digits": 0,
                          "unit": "K"
                        },
                        "Colour"
                      ]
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
                          "op": "not",
                          "arg": {
                            "bind": "light.isOn"
                          }
                        }
                      ]
                    },
                    "lines": 1,
                    "text": "Off"
                  }
                ]
              }
            ]
          }
        ],
        "contentLayout": "named",
        "input": "light",
        "action": "setWarmth",
        "value": {
          "bind": "light.kelvin"
        },
        "min": 1000,
        "max": 12000,
        "step": 50
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'd3f8203e-0c6c-4761-b916-7435932ff64a' WHERE id = '5d56a140-83ce-473f-aac4-ccc9d1d4c478';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '2.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '38a2c367-00a7-4d3a-b74f-fb6ff22c4bc7', '2.1.0', '385e7a3e39a8f72e7c4902add5b508e42e41b8cc540092818ff649bac7c5b932', $widget$
{
  "formatVersion": 2,
  "key": "haku.weather",
  "release": "2.1.0",
  "title": "Weather",
  "inputs": {
    "weather": {
      "capability": "weather.forecast.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Weather"
    }
  },
  "palette": {
    "weather": {
      "light": "#59647a",
      "dark": "#59647a"
    }
  },
  "container": {
    "background": {
      "kind": "color",
      "color": {
        "op": "match",
        "value": {
          "bind": "weather.condition"
        },
        "cases": {
          "sunny": "#3f78b0",
          "clear-night": "#3f4177",
          "partly-cloudy": "#4b718b",
          "cloudy": "#646a70",
          "fog": "#646a70",
          "rainy": "#59647a",
          "pouring": "#59647a",
          "lightning": "#574477",
          "lightning-rainy": "#574477",
          "snowy": "#577782",
          "snowy-rainy": "#577782",
          "hail": "#577782",
          "windy": "#3f7773",
          "exceptional": "#914f2f"
        }
      },
      "fallback": {
        "palette": "weather"
      }
    }
  },
  "layouts": [
    {
      "footprint": "2x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 2,
        "children": [
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "grow": true,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "tabular": true,
                "when": {
                  "bind": "weather.temperature"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.temperature"
                  },
                  "style": "number",
                  "digits": 0,
                  "unit": "°"
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "tabular": true,
                "color": "secondary",
                "when": {
                  "bind": "weather.high"
                },
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "join",
                      "args": [
                        "H ",
                        {
                          "op": "format",
                          "value": {
                            "bind": "weather.high"
                          },
                          "style": "number",
                          "digits": 0,
                          "unit": "°"
                        }
                      ],
                      "separator": ""
                    },
                    {
                      "op": "join",
                      "args": [
                        "L ",
                        {
                          "op": "format",
                          "value": {
                            "bind": "weather.low"
                          },
                          "style": "number",
                          "digits": 0,
                          "unit": "°"
                        }
                      ],
                      "separator": ""
                    }
                  ],
                  "separator": "  "
                }
              }
            ]
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "sunny"
              ]
            },
            "icon": {
              "name": "sunny"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "clear-night"
              ]
            },
            "icon": {
              "name": "bedtime"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "partly-cloudy"
              ]
            },
            "icon": {
              "name": "partly_cloudy_day"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "cloudy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "fog"
                  ]
                }
              ]
            },
            "icon": {
              "name": "cloud"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "exceptional"
              ]
            },
            "icon": {
              "name": "warning"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "rainy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "pouring"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "lightning-rainy"
                  ]
                }
              ]
            },
            "icon": {
              "name": "rainy"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "lightning"
              ]
            },
            "icon": {
              "name": "bolt"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "snowy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "snowy-rainy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "hail"
                  ]
                }
              ]
            },
            "icon": {
              "name": "ac_unit"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "windy"
              ]
            },
            "icon": {
              "name": "air"
            },
            "fill": true
          }
        ]
      }
    },
    {
      "footprint": "4x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 2,
        "children": [
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "sunny"
              ]
            },
            "icon": {
              "name": "sunny"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "clear-night"
              ]
            },
            "icon": {
              "name": "bedtime"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "partly-cloudy"
              ]
            },
            "icon": {
              "name": "partly_cloudy_day"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "cloudy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "fog"
                  ]
                }
              ]
            },
            "icon": {
              "name": "cloud"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "exceptional"
              ]
            },
            "icon": {
              "name": "warning"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "rainy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "pouring"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "lightning-rainy"
                  ]
                }
              ]
            },
            "icon": {
              "name": "rainy"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "lightning"
              ]
            },
            "icon": {
              "name": "bolt"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "snowy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "snowy-rainy"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "hail"
                  ]
                }
              ]
            },
            "icon": {
              "name": "ac_unit"
            },
            "fill": true
          },
          {
            "type": "icon",
            "when": {
              "op": "compare",
              "cmp": "eq",
              "args": [
                {
                  "bind": "weather.condition"
                },
                "windy"
              ]
            },
            "icon": {
              "name": "air"
            },
            "fill": true
          },
          {
            "type": "text",
            "role": "title",
            "lines": 1,
            "tabular": true,
            "when": {
              "bind": "weather.temperature"
            },
            "text": {
              "op": "format",
              "value": {
                "bind": "weather.temperature"
              },
              "style": "number",
              "digits": 0,
              "unit": "°"
            }
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "grow": true,
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "children": [
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "when": {
                      "bind": "weather.rainAt"
                    },
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 1,
                        "when": {
                          "bind": "weather.rainAt"
                        },
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "text": "Rain at"
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "tabular": true,
                            "text": {
                              "op": "format",
                              "value": {
                                "bind": "weather.rainAt"
                              },
                              "style": "hourOfDay"
                            }
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "when": {
                      "op": "not",
                      "arg": {
                        "bind": "weather.rainAt"
                      }
                    },
                    "children": [
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "when": {
                          "bind": "weather.condition"
                        },
                        "text": {
                          "op": "match",
                          "value": {
                            "bind": "weather.condition"
                          },
                          "cases": {
                            "sunny": "Sunny",
                            "clear-night": "Clear",
                            "partly-cloudy": "Partly cloudy",
                            "cloudy": "Cloudy",
                            "fog": "Fog",
                            "rainy": "Rain",
                            "pouring": "Pouring",
                            "lightning": "Lightning",
                            "lightning-rainy": "Thunderstorm",
                            "snowy": "Snow",
                            "snowy-rainy": "Sleet",
                            "hail": "Hail",
                            "windy": "Windy",
                            "exceptional": "Unusual weather"
                          }
                        }
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "tabular": true,
            "color": "secondary",
            "when": {
              "bind": "weather.high"
            },
            "text": {
              "op": "join",
              "args": [
                {
                  "op": "join",
                  "args": [
                    "H ",
                    {
                      "op": "format",
                      "value": {
                        "bind": "weather.high"
                      },
                      "style": "number",
                      "digits": 0,
                      "unit": "°"
                    }
                  ],
                  "separator": ""
                },
                {
                  "op": "join",
                  "args": [
                    "L ",
                    {
                      "op": "format",
                      "value": {
                        "bind": "weather.low"
                      },
                      "style": "number",
                      "digits": 0,
                      "unit": "°"
                    }
                  ],
                  "separator": ""
                }
              ],
              "separator": "  "
            }
          }
        ]
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 0.5,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 1,
            "align": "start",
            "children": [
              {
                "type": "text",
                "role": "caption",
                "lines": 2,
                "grow": true,
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "bind": "weather.location"
                    },
                    {
                      "bind": "setting.label"
                    }
                  ]
                }
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "sunny"
                  ]
                },
                "icon": {
                  "name": "sunny"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "clear-night"
                  ]
                },
                "icon": {
                  "name": "bedtime"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "partly-cloudy"
                  ]
                },
                "icon": {
                  "name": "partly_cloudy_day"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "cloudy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "fog"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "cloud"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "exceptional"
                  ]
                },
                "icon": {
                  "name": "warning"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "rainy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "pouring"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "lightning-rainy"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "rainy"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "lightning"
                  ]
                },
                "icon": {
                  "name": "bolt"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "snowy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "snowy-rainy"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "hail"
                      ]
                    }
                  ]
                },
                "icon": {
                  "name": "ac_unit"
                },
                "fill": true
              },
              {
                "type": "icon",
                "when": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    "windy"
                  ]
                },
                "icon": {
                  "name": "air"
                },
                "fill": true
              }
            ]
          },
          {
            "type": "text",
            "role": "display",
            "lines": 1,
            "tabular": true,
            "when": {
              "bind": "weather.temperature"
            },
            "text": {
              "op": "format",
              "value": {
                "bind": "weather.temperature"
              },
              "style": "number",
              "digits": 0,
              "unit": "°"
            }
          },
          {
            "type": "spacer"
          },
          {
            "type": "text",
            "role": "label",
            "lines": 1,
            "when": {
              "bind": "weather.condition"
            },
            "text": {
              "op": "match",
              "value": {
                "bind": "weather.condition"
              },
              "cases": {
                "sunny": "Sunny",
                "clear-night": "Clear",
                "partly-cloudy": "Partly cloudy",
                "cloudy": "Cloudy",
                "fog": "Fog",
                "rainy": "Rain",
                "pouring": "Pouring",
                "lightning": "Lightning",
                "lightning-rainy": "Thunderstorm",
                "snowy": "Snow",
                "snowy-rainy": "Sleet",
                "hail": "Hail",
                "windy": "Windy",
                "exceptional": "Unusual weather"
              }
            }
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "when": {
                  "bind": "weather.rainAt"
                },
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 1,
                    "when": {
                      "bind": "weather.rainAt"
                    },
                    "children": [
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "text": "Rain at"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "tabular": true,
                        "text": {
                          "op": "format",
                          "value": {
                            "bind": "weather.rainAt"
                          },
                          "style": "hourOfDay"
                        }
                      }
                    ]
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "when": {
                  "op": "not",
                  "arg": {
                    "bind": "weather.rainAt"
                  }
                },
                "children": [
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "tabular": true,
                    "color": "secondary",
                    "when": {
                      "bind": "weather.high"
                    },
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "op": "join",
                          "args": [
                            "H ",
                            {
                              "op": "format",
                              "value": {
                                "bind": "weather.high"
                              },
                              "style": "number",
                              "digits": 0,
                              "unit": "°"
                            }
                          ],
                          "separator": ""
                        },
                        {
                          "op": "join",
                          "args": [
                            "L ",
                            {
                              "op": "format",
                              "value": {
                                "bind": "weather.low"
                              },
                              "style": "number",
                              "digits": 0,
                              "unit": "°"
                            }
                          ],
                          "separator": ""
                        }
                      ],
                      "separator": "  "
                    }
                  }
                ]
              }
            ]
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '38a2c367-00a7-4d3a-b74f-fb6ff22c4bc7' WHERE id = 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31';
-- Published displays follow the renamed releases.
UPDATE haku_v1.display_revision_widgets AS pinned SET version_id = definition.active_version_id
  FROM haku_v1.widget_definitions AS definition
  WHERE definition.id = pinned.definition_id AND definition.key IN ('haku.button', 'haku.climate', 'haku.cover', 'haku.daily', 'haku.fan',
    'haku.forecast', 'haku.garage', 'haku.hourly', 'haku.icon-switch', 'haku.lamp', 'haku.light', 'haku.media', 'haku.readout', 'haku.slider',
    'haku.status', 'haku.switch', 'haku.warmth', 'haku.weather');
