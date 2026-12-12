-- The weather widgets (ADR-033 amendment, December 2026): Weather 2.0.0 is the weather now (2×1, 4×1, 2×2), Forecast 2.0.0
-- is now, the hours and the days in one tile (4×4, 4×6), and two new widgets show the Hourly forecast (2×2, 4×2, 2×4)
-- and the Daily forecast (2×2, 4×2, 2×4, 6×3). They share Haku's filled weather glyphs, medium in lists, tabular digits
-- and day lists of the days ahead.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.weather,haku.forecast,haku.hourly,haku.daily --new haku.hourly,haku.daily
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '2.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '108e7127-9167-4972-bd7e-1f482af50190', '2.0.0', '223276a0e72e12179344615a21236be186304797714cc376c61f2979348fbd3c', $widget$
{
  "formatVersion": 2,
  "key": "haku.weather",
  "release": "2.0.0",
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
              "name": "sun"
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
              "name": "moon"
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
              "name": "sun-cloud"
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
              "name": "alert"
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
              "name": "rain"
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
              "name": "flash"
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
              "name": "snow"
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
              "name": "wind"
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
              "name": "sun"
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
              "name": "moon"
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
              "name": "sun-cloud"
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
              "name": "alert"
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
              "name": "rain"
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
              "name": "flash"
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
              "name": "snow"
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
              "name": "wind"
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
                  "name": "sun"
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
                  "name": "moon"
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
                  "name": "sun-cloud"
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
                  "name": "alert"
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
                  "name": "rain"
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
                  "name": "flash"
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
                  "name": "snow"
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
                  "name": "wind"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '108e7127-9167-4972-bd7e-1f482af50190' WHERE id = 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a63f2338-b30a-4549-8a1d-2e31bf33541b', '2.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a63f2338-b30a-4549-8a1d-2e31bf33541b', '383a176b-6fff-4bea-b747-e15c5529657a', '2.0.0', 'bdd1d9dc9adf425233879b8ee7c7df4d8275fff3be39b446fdd9309ead6e79c1', $widget$
{
  "formatVersion": 2,
  "key": "haku.forecast",
  "release": "2.0.0",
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
                          "name": "sun"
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
                          "name": "moon"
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
                          "name": "sun-cloud"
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
                          "name": "alert"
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
                          "name": "rain"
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
                          "name": "flash"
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
                          "name": "snow"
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
                          "name": "wind"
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
                    "name": "sun"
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
                    "name": "moon"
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
                    "name": "sun-cloud"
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
                    "name": "alert"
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
                    "name": "rain"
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
                    "name": "flash"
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
                    "name": "snow"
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
                    "name": "wind"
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
                                "name": "sun"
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
                                "name": "moon"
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
                                "name": "sun-cloud"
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
                                "name": "alert"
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
                                "name": "rain"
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
                                "name": "flash"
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
                                "name": "snow"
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
                                "name": "wind"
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
                          "name": "sun"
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
                          "name": "moon"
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
                          "name": "sun-cloud"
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
                          "name": "alert"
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
                          "name": "rain"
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
                          "name": "flash"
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
                          "name": "snow"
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
                          "name": "wind"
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
                    "name": "sun"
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
                    "name": "moon"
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
                    "name": "sun-cloud"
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
                    "name": "alert"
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
                    "name": "rain"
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
                    "name": "flash"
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
                    "name": "snow"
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
                    "name": "wind"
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
                                "name": "sun"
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
                                "name": "moon"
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
                                "name": "sun-cloud"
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
                                "name": "alert"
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
                                "name": "rain"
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
                                "name": "flash"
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
                                "name": "snow"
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
                                "name": "wind"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '383a176b-6fff-4bea-b747-e15c5529657a' WHERE id = 'a63f2338-b30a-4549-8a1d-2e31bf33541b';
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('f6cb564c-71a7-4d06-b410-ba72eb12d293', 'haku.hourly');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('f6cb564c-71a7-4d06-b410-ba72eb12d293', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('f6cb564c-71a7-4d06-b410-ba72eb12d293', '9d10c8a8-3cf5-4c67-8569-fab6d1ea773b', '1.0.0', '4e7752a7018dcb5bf98841f3d07d2ae04a4dc81d5f0ce876d14323c27284be3f', $widget$
{
  "formatVersion": 2,
  "key": "haku.hourly",
  "release": "1.0.0",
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
                  "name": "sun"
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
                  "name": "moon"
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
                  "name": "sun-cloud"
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
                  "name": "alert"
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
                  "name": "rain"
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
                  "name": "flash"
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
                  "name": "snow"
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
                  "name": "wind"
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
                    "name": "sun"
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
                    "name": "moon"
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
                    "name": "sun-cloud"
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
                    "name": "alert"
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
                    "name": "rain"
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
                    "name": "flash"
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
                    "name": "snow"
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
                    "name": "wind"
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
                      "name": "sun"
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
                      "name": "moon"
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
                      "name": "sun-cloud"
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
                      "name": "alert"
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
                      "name": "rain"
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
                      "name": "flash"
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
                      "name": "snow"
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
                      "name": "wind"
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
                    "name": "sun"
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
                    "name": "moon"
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
                    "name": "sun-cloud"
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
                    "name": "alert"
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
                    "name": "rain"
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
                    "name": "flash"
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
                    "name": "snow"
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
                    "name": "wind"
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
                      "name": "sun"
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
                      "name": "moon"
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
                      "name": "sun-cloud"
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
                      "name": "alert"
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
                      "name": "rain"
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
                      "name": "flash"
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
                      "name": "snow"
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
                      "name": "wind"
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
                    "name": "sun"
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
                    "name": "moon"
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
                    "name": "sun-cloud"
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
                    "name": "alert"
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
                    "name": "rain"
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
                    "name": "flash"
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
                    "name": "snow"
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
                    "name": "wind"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '9d10c8a8-3cf5-4c67-8569-fab6d1ea773b' WHERE id = 'f6cb564c-71a7-4d06-b410-ba72eb12d293';
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('f0c5db06-b110-420b-b593-dc15837f1cc4', 'haku.daily');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('f0c5db06-b110-420b-b593-dc15837f1cc4', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('f0c5db06-b110-420b-b593-dc15837f1cc4', 'f717ce6c-f25f-4868-ba73-11d9d1ee57fe', '1.0.0', 'd1b02089460bd22c165e40c05a1ca0e1bd188a55cde2da6d203af71ca94e9ed0', $widget$
{
  "formatVersion": 2,
  "key": "haku.daily",
  "release": "1.0.0",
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
                  "name": "sun"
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
                  "name": "moon"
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
                  "name": "sun-cloud"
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
                  "name": "alert"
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
                  "name": "rain"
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
                  "name": "flash"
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
                  "name": "snow"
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
                  "name": "wind"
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
                                "name": "sun"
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
                                "name": "moon"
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
                                "name": "sun-cloud"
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
                                "name": "alert"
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
                                "name": "rain"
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
                                "name": "flash"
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
                                "name": "snow"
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
                                "name": "wind"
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
                    "name": "sun"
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
                    "name": "moon"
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
                    "name": "sun-cloud"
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
                    "name": "alert"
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
                    "name": "rain"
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
                    "name": "flash"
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
                    "name": "snow"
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
                    "name": "wind"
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
                      "name": "sun"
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
                      "name": "moon"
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
                      "name": "sun-cloud"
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
                      "name": "alert"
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
                      "name": "rain"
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
                      "name": "flash"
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
                      "name": "snow"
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
                      "name": "wind"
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
                                "name": "sun"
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
                                "name": "moon"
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
                                "name": "sun-cloud"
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
                                "name": "alert"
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
                                "name": "rain"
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
                                "name": "flash"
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
                                "name": "snow"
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
                                "name": "wind"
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
                          "name": "sun"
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
                          "name": "moon"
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
                          "name": "sun-cloud"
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
                          "name": "alert"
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
                          "name": "rain"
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
                          "name": "flash"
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
                          "name": "snow"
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
                          "name": "wind"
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
                    "name": "sun"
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
                    "name": "moon"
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
                    "name": "sun-cloud"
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
                    "name": "alert"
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
                    "name": "rain"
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
                    "name": "flash"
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
                    "name": "snow"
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
                    "name": "wind"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'f717ce6c-f25f-4868-ba73-11d9d1ee57fe' WHERE id = 'f0c5db06-b110-420b-b593-dc15837f1cc4';
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));

-- Placed widgets move where the new set has no matching size: Weather 4×2 becomes the Hourly forecast (a header over
-- the hours, as the old 4×2 showed), and Forecast 4×2 becomes the Daily forecast; that widget's 4×4 placements in
-- another orientation shrink to 4×2, as Daily has no 4×4. Weather 2×2 and Forecast 4×4 keep their widget and take the
-- new layouts. Drafts, published revisions and their pinned versions move alike, so displays keep showing them
-- without republishing; a footprint counts whether it is placed on a page or parked in Unplaced.
CREATE FUNCTION pg_temp.weather_moves(document jsonb, parked jsonb) RETURNS jsonb LANGUAGE sql AS $fn$
  SELECT COALESCE(jsonb_object_agg(widget ->> 'id', CASE widget ->> 'definitionId'
      WHEN 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31' THEN 'f6cb564c-71a7-4d06-b410-ba72eb12d293'
      ELSE 'f0c5db06-b110-420b-b593-dc15837f1cc4' END), '{}'::jsonb)
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(document -> 'pages') = 'array' THEN document -> 'pages' ELSE '[]' END) AS pages(page)
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(page -> 'widgets') = 'array' THEN page -> 'widgets' ELSE '[]' END) AS widgets(widget)
  WHERE widget ->> 'definitionId' IN ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', 'a63f2338-b30a-4549-8a1d-2e31bf33541b')
    AND (EXISTS (
      SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(page -> 'layouts') = 'object' THEN page -> 'layouts' ELSE '{}' END) AS layouts(orientation, layout)
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(layout -> 'placements') = 'array' THEN layout -> 'placements' ELSE '[]' END) AS placements(placement)
      WHERE placement ->> 'instanceId' = widget ->> 'id' AND placement ->> 'cols' = '4' AND placement ->> 'rows' = '2'
    ) OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(parked) = 'array' THEN parked ELSE '[]' END) AS points(point)
      WHERE point ->> 'instanceId' = widget ->> 'id' AND point ->> 'cols' = '4' AND point ->> 'rows' = '2'
    ))
$fn$;

-- A placement or parked point of a widget that became the Daily forecast shrinks from 4×4 to 4×2.
CREATE FUNCTION pg_temp.shrunk(point jsonb, moves jsonb) RETURNS jsonb LANGUAGE sql AS $fn$
  SELECT CASE WHEN moves ->> (point ->> 'instanceId') = 'f0c5db06-b110-420b-b593-dc15837f1cc4' AND point ->> 'cols' = '4' AND point ->> 'rows' = '4'
    THEN jsonb_set(point, '{rows}', '2') ELSE point END
$fn$;

CREATE FUNCTION pg_temp.moved(document jsonb, moves jsonb) RETURNS jsonb LANGUAGE sql AS $fn$
  SELECT jsonb_set(document, '{pages}', COALESCE((
    SELECT jsonb_agg(jsonb_set(jsonb_set(page,
      '{widgets}', COALESCE((
        SELECT jsonb_agg(CASE WHEN moves ? (widget ->> 'id') THEN jsonb_set(widget, '{definitionId}', moves -> (widget ->> 'id')) ELSE widget END ORDER BY widget_index)
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(page -> 'widgets') = 'array' THEN page -> 'widgets' ELSE '[]' END) WITH ORDINALITY AS widgets(widget, widget_index)), '[]'::jsonb)),
      '{layouts}', COALESCE((
        SELECT jsonb_object_agg(orientation, CASE WHEN jsonb_typeof(layout -> 'placements') <> 'array' THEN layout ELSE jsonb_set(layout, '{placements}', COALESCE((
          SELECT jsonb_agg(pg_temp.shrunk(placement, moves) ORDER BY placement_index)
          FROM jsonb_array_elements(layout -> 'placements') WITH ORDINALITY AS placements(placement, placement_index)), '[]'::jsonb)) END)
        FROM jsonb_each(CASE WHEN jsonb_typeof(page -> 'layouts') = 'object' THEN page -> 'layouts' ELSE '{}' END) AS layouts(orientation, layout)), '{}'::jsonb))
      ORDER BY page_index)
    FROM jsonb_array_elements(document -> 'pages') WITH ORDINALITY AS pages(page, page_index)
  ), '[]'::jsonb))
$fn$;

CREATE TEMPORARY TABLE pg_temp.draft_moves ON COMMIT DROP AS
SELECT display_id, pg_temp.weather_moves(document, parked_positions) AS moves FROM haku_v1.display_drafts
WHERE document::text LIKE '%a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31%' OR document::text LIKE '%a63f2338-b30a-4549-8a1d-2e31bf33541b%';
UPDATE haku_v1.display_drafts AS draft
  SET document = pg_temp.moved(draft.document, moves.moves),
    parked_positions = CASE WHEN jsonb_typeof(draft.parked_positions) = 'array' THEN COALESCE((
      SELECT jsonb_agg(pg_temp.shrunk(point, moves.moves) ORDER BY point_index)
      FROM jsonb_array_elements(draft.parked_positions) WITH ORDINALITY AS points(point, point_index)), '[]'::jsonb) ELSE draft.parked_positions END,
    version = draft.version + 1
  FROM pg_temp.draft_moves AS moves
  WHERE moves.display_id = draft.display_id AND moves.moves <> '{}'::jsonb;

CREATE TEMPORARY TABLE pg_temp.revision_moves ON COMMIT DROP AS
SELECT display_id, id AS revision_id, pg_temp.weather_moves(document, '[]'::jsonb) AS moves FROM haku_v1.display_revisions
WHERE document::text LIKE '%a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31%' OR document::text LIKE '%a63f2338-b30a-4549-8a1d-2e31bf33541b%';
UPDATE haku_v1.display_revisions AS revision SET document = pg_temp.moved(revision.document, moves.moves)
  FROM pg_temp.revision_moves AS moves
  WHERE moves.display_id = revision.display_id AND moves.revision_id = revision.id AND moves.moves <> '{}'::jsonb;
-- A moved widget's published row pins its new widget's version.
UPDATE haku_v1.display_revision_widgets AS pinned
  SET definition_id = (moves.moves ->> pinned.instance_id::text)::uuid,
    version_id = (SELECT active_version_id FROM haku_v1.widget_definitions WHERE id = (moves.moves ->> pinned.instance_id::text)::uuid)
  FROM pg_temp.revision_moves AS moves
  WHERE moves.display_id = pinned.display_id AND moves.revision_id = pinned.revision_id AND moves.moves ? pinned.instance_id::text;
