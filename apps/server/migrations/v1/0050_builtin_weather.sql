-- Built-in Weather widget for weather.forecast.v1 (ADR-032): always tinted by the condition under the satin finish, as
-- the "Custom widget backgrounds" board draws it; 2×2 the place, glyph, temperature, condition and today's high and
-- low, 4×2 adds the next five hours. packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each
-- built-in still matches packages/sdk/builtins.
-- A built-in must stay active, which a new definition can only be once its version exists.
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', 'haku.weather');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', 'b8d0f2a4-6c8e-4a1c-9e3f-5b7d9f1b3d52', '1.0.0', '02640adad912dbee4d54acab60cc3dcb332e43498a1a006ef3521d6678692517', $widget$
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
          "clear-night": "#36406e",
          "partly-cloudy": "#4c6d92",
          "cloudy": "#5b6672",
          "fog": "#646b74",
          "rainy": "#59647a",
          "pouring": "#4b526a",
          "lightning": "#4d4a6e",
          "lightning-rainy": "#4d4a6e",
          "snowy": "#6b7f99",
          "snowy-rainy": "#62728a",
          "hail": "#62728a",
          "windy": "#4f7884",
          "exceptional": "#6b5b7a"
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
        "gap": 2,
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
                "role": "title",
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
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "exceptional"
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
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "children": [
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "weight": "medium",
                "color": "primary",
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
                "axis": "horizontal",
                "gap": 1,
                "children": [
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "when": {
                      "bind": "weather.high"
                    },
                    "text": "H"
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "when": {
                      "bind": "weather.high"
                    },
                    "text": {
                      "op": "format",
                      "value": {
                        "bind": "weather.high"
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
                      "bind": "weather.low"
                    },
                    "text": "L"
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "when": {
                      "bind": "weather.low"
                    },
                    "text": {
                      "op": "format",
                      "value": {
                        "bind": "weather.low"
                      },
                      "style": "number",
                      "digits": 0,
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
      "footprint": "4x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 2,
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
                "role": "title",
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
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "weather.condition"
                        },
                        "exceptional"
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
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "center",
            "children": [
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
                "type": "spacer"
              },
              {
                "type": "repeat",
                "axis": "horizontal",
                "gap": 2.5,
                "items": {
                  "bind": "weather.hourly"
                },
                "limit": 5,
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
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.time"
                        },
                        "style": "hour"
                      }
                    },
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "weight": "medium",
                      "color": "primary",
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
              }
            ]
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
                "type": "text",
                "role": "label",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "weather.condition"
                    },
                    {
                      "bind": "weather.high"
                    }
                  ]
                },
                "text": "·"
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "bind": "weather.high"
                },
                "text": "H"
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "bind": "weather.high"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.high"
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
                  "bind": "weather.low"
                },
                "text": "L"
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "when": {
                  "bind": "weather.low"
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "weather.low"
                  },
                  "style": "number",
                  "digits": 0,
                  "unit": "°"
                }
              }
            ]
          },
          {
            "type": "spacer"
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
