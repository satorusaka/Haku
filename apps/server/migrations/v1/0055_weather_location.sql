-- Weather 1.2.0: the top line names the forecast's location (Home Assistant's location name) and falls back to the
-- widget's label when the forecast doesn't name one. Published revisions keep the version they were published with; new
-- publications use this one. packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still
-- matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '1bcfcfae-c061-4eb9-9326-b06949b83dbe', '1.2.0', '34ebb225b3c1b2b04bec00f2e4f5285e835f082b31580ca6aedc6acce8b598f2', $widget$
{
  "formatVersion": 2,
  "key": "haku.weather",
  "release": "1.2.0",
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
                      "type": "stack",
                      "axis": "vertical",
                      "gap": 0.5,
                      "align": "center",
                      "justify": "between",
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
                              88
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
                                88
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
                              75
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
                                75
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
                              63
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
                                63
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
                              38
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
                                38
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
                              25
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
                                25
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
                              13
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
                                13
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '1bcfcfae-c061-4eb9-9326-b06949b83dbe' WHERE id = 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31';
