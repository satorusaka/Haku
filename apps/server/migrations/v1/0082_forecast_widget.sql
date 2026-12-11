-- Forecast 1.0.0 (HA round-out, part 4): the daily forecast of weather.forecast.v1, five days on 4×2 and seven on 4×4, with a low-to-high bar across the span.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.forecast --new haku.forecast
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('a63f2338-b30a-4549-8a1d-2e31bf33541b', 'haku.forecast');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a63f2338-b30a-4549-8a1d-2e31bf33541b', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a63f2338-b30a-4549-8a1d-2e31bf33541b', '209e1259-6fd1-4830-8659-404710845349', '1.0.0', 'e6ca7a5d995db4edf78e2c120643dfebd3d4bb0173bda5ff07f3c9c2b8cc1423', $widget$
{
  "formatVersion": 2,
  "key": "haku.forecast",
  "release": "1.0.0",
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
      "footprint": "4x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 0,
        "children": [
          {
            "type": "well",
            "grow": true,
            "when": {
              "bind": "weather.daily.0"
            },
            "children": [
              {
                "type": "repeat",
                "axis": "horizontal",
                "gap": 0,
                "items": {
                  "bind": "weather.daily"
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
                      "color": "secondary",
                      "text": {
                        "op": "default",
                        "args": [
                          {
                            "op": "match",
                            "value": {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            "cases": {
                              "0": "Today"
                            }
                          },
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "weekday"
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
                            "bind": "item.condition"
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
                            "bind": "item.condition"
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
                            "bind": "item.condition"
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
                          "windy"
                        ]
                      },
                      "icon": {
                        "name": "wind"
                      }
                    },
                    {
                      "type": "text",
                      "role": "body",
                      "lines": 1,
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
                      "type": "bar",
                      "from": {
                        "bind": "item.low"
                      },
                      "min": {
                        "op": "min",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "low"
                      },
                      "max": {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high"
                      },
                      "axis": "vertical",
                      "value": {
                        "bind": "item.high"
                      }
                    },
                    {
                      "type": "text",
                      "role": "caption",
                      "lines": 1,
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
              }
            ]
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 2,
            "when": {
              "op": "not",
              "arg": {
                "bind": "weather.daily.0"
              }
            },
            "children": [
              {
                "type": "text",
                "role": "caption",
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    {
                      "op": "default",
                      "args": [
                        {
                          "bind": "weather.location"
                        },
                        {
                          "bind": "setting.label"
                        }
                      ]
                    },
                    "5 days"
                  ],
                  "separator": " · "
                }
              },
              {
                "type": "text",
                "role": "label",
                "when": {
                  "op": "not",
                  "arg": {
                    "bind": "weather.daily.0"
                  }
                },
                "text": "No daily forecast"
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x4",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 2,
        "children": [
          {
            "type": "text",
            "role": "caption",
            "lines": 1,
            "text": {
              "op": "join",
              "args": [
                {
                  "op": "default",
                  "args": [
                    {
                      "bind": "weather.location"
                    },
                    {
                      "bind": "setting.label"
                    }
                  ]
                },
                "7 days"
              ],
              "separator": " · "
            }
          },
          {
            "type": "repeat",
            "gap": 2,
            "items": {
              "bind": "weather.daily"
            },
            "limit": 7,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 3,
              "children": [
                {
                  "type": "stack",
                  "axis": "horizontal",
                  "gap": 2,
                  "grow": true,
                  "children": [
                    {
                      "type": "text",
                      "role": "body",
                      "lines": 1,
                      "grow": true,
                      "text": {
                        "op": "default",
                        "args": [
                          {
                            "op": "match",
                            "value": {
                              "op": "format",
                              "value": {
                                "bind": "item.time"
                              },
                              "style": "dayOffset"
                            },
                            "cases": {
                              "0": "Today"
                            }
                          },
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.time"
                            },
                            "style": "weekday"
                          }
                        ]
                      }
                    },
                    {
                      "type": "text",
                      "role": "caption",
                      "lines": 1,
                      "color": "secondary",
                      "when": {
                        "bind": "item.precipitation"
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
                            "bind": "item.condition"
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
                  "grow": true,
                  "children": [
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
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
                        "field": "low"
                      },
                      "max": {
                        "op": "max",
                        "list": {
                          "bind": "weather.daily"
                        },
                        "field": "high"
                      },
                      "axis": "horizontal",
                      "value": {
                        "bind": "item.high"
                      }
                    },
                    {
                      "type": "text",
                      "role": "body",
                      "lines": 1,
                      "text": {
                        "op": "format",
                        "value": {
                          "bind": "item.high"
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
          },
          {
            "type": "text",
            "role": "label",
            "when": {
              "op": "not",
              "arg": {
                "bind": "weather.daily.0"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '209e1259-6fd1-4830-8659-404710845349' WHERE id = 'a63f2338-b30a-4549-8a1d-2e31bf33541b';
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
