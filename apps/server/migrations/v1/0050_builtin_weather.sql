-- Built-in Weather widget for weather.forecast.v1 (ADR-032): laid out as the Home board draws it, always tinted by the
-- condition under the satin finish; the place, glyph, temperature and when rain is next likely, and at 4×2 a well of
-- the next six hours with the chance of rain as dots. packages/sdk/test/builtins-migration.test.mjs checks the latest
-- seed of each built-in still matches packages/sdk/builtins.
-- A built-in must stay active, which a new definition can only be once its version exists.
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', 'haku.weather');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', 'b8d0f2a4-6c8e-4a1c-9e3f-5b7d9f1b3d52', '1.0.0', '2ab02eebae657943a0bfa105b8b6404a4d10f018b56093961ed41f1391aa11c1', $widget$
{
  "formatVersion": 2,
  "key": "haku.weather",
  "release": "1.0.0",
  "title": "Weather",
  "inputs": {
    "weather": {
      "capability": "weather.forecast.v1"
    }
  },
  "settingDefaults": {
    "label": "Weather"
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
                "type": "text",
                "role": "caption",
                "lines": 1,
                "text": {
                  "bind": "setting.label"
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
                  "name": "sun"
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
                    "clear-night"
                  ]
                },
                "icon": {
                  "name": "moon"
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
                    "partly-cloudy"
                  ]
                },
                "icon": {
                  "name": "sun-cloud"
                }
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
                    "exceptional"
                  ]
                },
                "icon": {
                  "name": "alert"
                }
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
                  "name": "rain"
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
                    "lightning"
                  ]
                },
                "icon": {
                  "name": "flash"
                }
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
                  "name": "snow"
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
                    "windy"
                  ]
                },
                "icon": {
                  "name": "wind"
                }
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "text",
            "role": "display",
            "lines": 1,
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
            "axis": "horizontal",
            "gap": 1,
            "children": [
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "bind": "weather.rainAt"
                },
                "text": "Rain at"
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "bind": "weather.rainAt"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.rainAt"
                  },
                  "style": "time"
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "not",
                      "arg": {
                        "bind": "weather.rainAt"
                      }
                    },
                    {
                      "bind": "weather.condition"
                    }
                  ]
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
    },
    {
      "footprint": "4x2",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 2.5,
        "align": "stretch",
        "children": [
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
                    "type": "text",
                    "role": "caption",
                    "lines": 1,
                    "text": {
                      "bind": "setting.label"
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
                      "name": "sun"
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
                        "clear-night"
                      ]
                    },
                    "icon": {
                      "name": "moon"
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
                        "partly-cloudy"
                      ]
                    },
                    "icon": {
                      "name": "sun-cloud"
                    }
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
                        "exceptional"
                      ]
                    },
                    "icon": {
                      "name": "alert"
                    }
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
                      "name": "rain"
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
                        "lightning"
                      ]
                    },
                    "icon": {
                      "name": "flash"
                    }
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
                      "name": "snow"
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
                        "windy"
                      ]
                    },
                    "icon": {
                      "name": "wind"
                    }
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "text",
                "role": "display",
                "lines": 1,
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
                "axis": "horizontal",
                "gap": 1,
                "children": [
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "when": {
                      "bind": "weather.rainAt"
                    },
                    "text": "Rain at"
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "when": {
                      "bind": "weather.rainAt"
                    },
                    "text": {
                      "op": "format",
                      "value": {
                        "bind": "weather.rainAt"
                      },
                      "style": "time"
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "op": "not",
                          "arg": {
                            "bind": "weather.rainAt"
                          }
                        },
                        {
                          "bind": "weather.condition"
                        }
                      ]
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
          },
          {
            "type": "well",
            "children": [
              {
                "type": "repeat",
                "axis": "horizontal",
                "gap": 0,
                "items": {
                  "bind": "weather.hourly"
                },
                "limit": 6,
                "template": {
                  "type": "stack",
                  "axis": "vertical",
                  "gap": 2,
                  "align": "center",
                  "children": [
                    {
                      "type": "text",
                      "role": "caption",
                      "lines": 1,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.temperature"
                        },
                        "style": "number",
                        "digits": 0
                      }
                    },
                    {
                      "type": "spacer"
                    },
                    {
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 1,
                      "align": "center",
                      "children": [
                        {
                          "type": "shape",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "item.precipitation"
                              },
                              83
                            ]
                          },
                          "shape": "circle",
                          "fill": "accent"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "not",
                            "arg": {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "item.precipitation"
                                },
                                83
                              ]
                            }
                          },
                          "shape": "circle",
                          "fill": "fillStrong"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "item.precipitation"
                              },
                              67
                            ]
                          },
                          "shape": "circle",
                          "fill": "accent"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "not",
                            "arg": {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "item.precipitation"
                                },
                                67
                              ]
                            }
                          },
                          "shape": "circle",
                          "fill": "fillStrong"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "item.precipitation"
                              },
                              50
                            ]
                          },
                          "shape": "circle",
                          "fill": "accent"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "not",
                            "arg": {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "item.precipitation"
                                },
                                50
                              ]
                            }
                          },
                          "shape": "circle",
                          "fill": "fillStrong"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "item.precipitation"
                              },
                              33
                            ]
                          },
                          "shape": "circle",
                          "fill": "accent"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "not",
                            "arg": {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "item.precipitation"
                                },
                                33
                              ]
                            }
                          },
                          "shape": "circle",
                          "fill": "fillStrong"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "item.precipitation"
                              },
                              17
                            ]
                          },
                          "shape": "circle",
                          "fill": "accent"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "not",
                            "arg": {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "item.precipitation"
                                },
                                17
                              ]
                            }
                          },
                          "shape": "circle",
                          "fill": "fillStrong"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "bind": "item.precipitation"
                              },
                              0
                            ]
                          },
                          "shape": "circle",
                          "fill": "accent"
                        },
                        {
                          "type": "shape",
                          "when": {
                            "op": "not",
                            "arg": {
                              "op": "compare",
                              "cmp": "gt",
                              "args": [
                                {
                                  "bind": "item.precipitation"
                                },
                                0
                              ]
                            }
                          },
                          "shape": "circle",
                          "fill": "fillStrong"
                        }
                      ]
                    },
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
                        "style": "hour"
                      }
                    }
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
UPDATE haku_v1.widget_definitions SET active_version_id = 'b8d0f2a4-6c8e-4a1c-9e3f-5b7d9f1b3d52' WHERE id = 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31';

ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
