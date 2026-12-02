-- Built-in widgets rebuilt on the ADR-032 surface controls and templates (HAK-140): Light becomes a switch at 1×1 and
-- 2×1 and a brightness slider elsewhere (setLevel, HAK-99); Clock, Date and Calendar lose their wells; Media 4×2 gets
-- artwork, three transport targets and counting progress. Published revisions keep the version they were published
-- with; new placements use these. Generated from packages/sdk/builtins; packages/sdk/test/builtins-migration.test.mjs
-- checks the latest seed of each built-in still matches.

INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', '3.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('70279dd1-697d-4d90-a96c-ae7ed2921e64', '4a686a15-7b6e-4e94-9813-b3809cf92380', '3.0.0', '30e7f39f5858bc535dcb9c67eb0517f517b8c9819508ff4f4d509d59e02d01a3', $widget$
{
  "formatVersion": 2,
  "key": "haku.light",
  "release": "3.0.0",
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
                      "bind": "light.isOn"
                    },
                    "text": "On"
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "op": "not",
                      "arg": {
                        "bind": "light.isOn"
                      }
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
            "type": "text",
            "role": "title",
            "lines": 1,
            "text": {
              "bind": "setting.label"
            }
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
            "type": "text",
            "role": "title",
            "lines": 1,
            "text": {
              "bind": "setting.label"
            }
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '4a686a15-7b6e-4e94-9813-b3809cf92380' WHERE id = '70279dd1-697d-4d90-a96c-ae7ed2921e64';

INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '3.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', 'd5349403-1fea-4c82-afd6-d60469249eff', '3.0.0', '8085e286178ced89f34c00597875ea4174daec9ca9ee7e972080415e0abcfd20', $widget$
{
  "formatVersion": 2,
  "key": "haku.clock",
  "release": "3.0.0",
  "title": "Clock",
  "inputs": {},
  "settingDefaults": {
    "label": "Clock",
    "hourCycle": "h23"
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
            "text": {
              "bind": "setting.label"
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
            "text": {
              "bind": "setting.label"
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
            "text": {
              "bind": "setting.label"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'd5349403-1fea-4c82-afd6-d60469249eff' WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';

INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', '3.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', 'e1aa5cf3-5d47-4e9f-92a2-27e7dbc0ca27', '3.0.0', 'e173ee9795861babb9ecc9b908d0055355933ca1f7317bc2cee2dcfdd405c1c1', $widget$
{
  "formatVersion": 2,
  "key": "haku.date",
  "release": "3.0.0",
  "title": "Date",
  "inputs": {},
  "settingDefaults": {
    "label": "Date"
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
        "axis": "vertical",
        "gap": 1,
        "justify": "center",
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
            "type": "stack",
            "axis": "horizontal",
            "align": "end",
            "children": [
              {
                "type": "date",
                "style": "day"
              },
              {
                "type": "spacer"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'e1aa5cf3-5d47-4e9f-92a2-27e7dbc0ca27' WHERE id = '5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31';

INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '2.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', 'cf13886c-83af-4332-a016-ad91e7500c93', '2.0.0', '54252e6f84a4e473541c5bb620e64c95df86e425adf106d584f11d49537b0b22', $widget$
{
  "formatVersion": 2,
  "key": "haku.media",
  "release": "2.0.0",
  "title": "Media",
  "inputs": {
    "media": {
      "capability": "media.playback.v1"
    }
  },
  "settingDefaults": {
    "label": "Now playing"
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
            "axis": "vertical",
            "gap": 1.5,
            "children": [
              {
                "type": "text",
                "role": "caption",
                "text": {
                  "bind": "setting.label"
                }
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 1,
                "children": [
                  {
                    "type": "text",
                    "role": "title",
                    "lines": 1,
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
                    },
                    "text": {
                      "bind": "media.artist"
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
            "type": "stack",
            "axis": "horizontal",
            "justify": "between",
            "gap": 0,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "previous"
                },
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "media.supports.previous"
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
                    }
                  ]
                },
                "input": "media",
                "action": "previous"
              },
              {
                "type": "button",
                "icon": {
                  "name": "play"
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
              },
              {
                "type": "button",
                "icon": {
                  "name": "next"
                },
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "media.supports.next"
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
                    }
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
                "axis": "vertical",
                "gap": 1.5,
                "children": [
                  {
                    "type": "text",
                    "role": "caption",
                    "text": {
                      "bind": "setting.label"
                    }
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 1,
                    "children": [
                      {
                        "type": "text",
                        "role": "title",
                        "lines": 1,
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
                        },
                        "text": {
                          "bind": "media.artist"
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
                "type": "stack",
                "axis": "vertical",
                "gap": 2.5,
                "align": "stretch",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "justify": "between",
                    "gap": 0,
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "previous"
                        },
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "media.supports.previous"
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
                            }
                          ]
                        },
                        "input": "media",
                        "action": "previous"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "play"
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
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "next"
                        },
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "media.supports.next"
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
                            }
                          ]
                        },
                        "input": "media",
                        "action": "next"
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
                    "when": {
                      "bind": "media.duration"
                    },
                    "position": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "media.position"
                        },
                        0
                      ]
                    },
                    "duration": {
                      "bind": "media.duration"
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
      "footprint": "4x4",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3,
        "align": "stretch",
        "children": [
          {
            "type": "image",
            "fit": "fill",
            "when": {
              "bind": "media.artwork"
            },
            "source": {
              "bind": "media.artwork"
            }
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 1.5,
            "children": [
              {
                "type": "text",
                "role": "caption",
                "text": {
                  "bind": "setting.label"
                }
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 1,
                "children": [
                  {
                    "type": "text",
                    "role": "title",
                    "lines": 1,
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
                    },
                    "text": {
                      "bind": "media.artist"
                    }
                  }
                ]
              }
            ]
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "justify": "between",
            "gap": 0,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "previous"
                },
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "media.supports.previous"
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
                    }
                  ]
                },
                "input": "media",
                "action": "previous"
              },
              {
                "type": "button",
                "icon": {
                  "name": "play"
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
              },
              {
                "type": "button",
                "icon": {
                  "name": "next"
                },
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "media.supports.next"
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
                    }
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
      "footprint": "2x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "children": [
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
                },
                "text": {
                  "bind": "media.artist"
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
            "gap": 0,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "play"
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
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'cf13886c-83af-4332-a016-ad91e7500c93' WHERE id = 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73';

INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '2.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '85c0bf82-835b-4840-ac6b-d1b3395e6824', '2.0.0', '800b5ccb0fec53aaa3fb937cd38dd573c5803a37807e6d1b1d9f262a3bd71fd1', $widget$
{
  "formatVersion": 2,
  "key": "haku.calendar",
  "release": "2.0.0",
  "title": "Calendar",
  "inputs": {
    "calendar": {
      "capability": "calendar.events.v1"
    }
  },
  "settingDefaults": {
    "label": "Calendar"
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
                "type": "text",
                "role": "caption",
                "text": "Next up"
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 1,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "when": {
                  "bind": "calendar.events.0.title"
                },
                "text": {
                  "bind": "calendar.events.0.title"
                }
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 0,
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 1,
                    "when": {
                      "op": "and",
                      "args": [
                        {
                          "bind": "calendar.events.0.title"
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "calendar.events.0.allDay"
                          }
                        }
                      ]
                    },
                    "children": [
                      {
                        "type": "text",
                        "role": "label",
                        "text": {
                          "op": "format",
                          "value": {
                            "bind": "calendar.events.0.start"
                          },
                          "style": "time"
                        }
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "text": "–"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "text": {
                          "op": "format",
                          "value": {
                            "bind": "calendar.events.0.end"
                          },
                          "style": "time"
                        }
                      }
                    ]
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "when": {
                      "bind": "calendar.events.0.allDay"
                    },
                    "text": "All day"
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "when": {
                      "bind": "calendar.events.0.calendar"
                    },
                    "text": {
                      "bind": "calendar.events.0.calendar"
                    }
                  }
                ]
              }
            ]
          },
          {
            "type": "text",
            "role": "label",
            "when": {
              "op": "not",
              "arg": {
                "bind": "calendar.events.0"
              }
            },
            "text": "No upcoming events"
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
            "children": [
              {
                "type": "shape",
                "shape": "circle",
                "fill": "accent"
              },
              {
                "type": "text",
                "role": "caption",
                "text": "Next up"
              }
            ]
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
                "type": "stack",
                "axis": "vertical",
                "gap": 1,
                "children": [
                  {
                    "type": "text",
                    "role": "title",
                    "lines": 1,
                    "when": {
                      "bind": "calendar.events.0.title"
                    },
                    "text": {
                      "bind": "calendar.events.0.title"
                    }
                  },
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "gap": 0,
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 1,
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "bind": "calendar.events.0.title"
                            },
                            {
                              "op": "not",
                              "arg": {
                                "bind": "calendar.events.0.allDay"
                              }
                            }
                          ]
                        },
                        "children": [
                          {
                            "type": "text",
                            "role": "label",
                            "text": {
                              "op": "format",
                              "value": {
                                "bind": "calendar.events.0.start"
                              },
                              "style": "time"
                            }
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "text": "–"
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "text": {
                              "op": "format",
                              "value": {
                                "bind": "calendar.events.0.end"
                              },
                              "style": "time"
                            }
                          }
                        ]
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "when": {
                          "bind": "calendar.events.0.allDay"
                        },
                        "text": "All day"
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "when": {
                          "bind": "calendar.events.0.calendar"
                        },
                        "text": {
                          "bind": "calendar.events.0.calendar"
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
                "type": "stack",
                "axis": "vertical",
                "align": "end",
                "gap": 1,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "and",
                      "args": [
                        {
                          "bind": "calendar.events.0.title"
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "calendar.events.0.allDay"
                          }
                        }
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "ne",
                      "args": [
                        {
                          "op": "format",
                          "value": {
                            "bind": "calendar.events.0.start"
                          },
                          "style": "minutes"
                        },
                        "0"
                      ]
                    }
                  ]
                },
                "children": [
                  {
                    "type": "value",
                    "transition": "numberRoll",
                    "value": {
                      "op": "format",
                      "value": {
                        "bind": "calendar.events.0.start"
                      },
                      "style": "minutes"
                    }
                  },
                  {
                    "type": "text",
                    "role": "caption",
                    "text": "min to go"
                  }
                ]
              }
            ]
          },
          {
            "type": "text",
            "role": "label",
            "when": {
              "op": "not",
              "arg": {
                "bind": "calendar.events.0"
              }
            },
            "text": "No upcoming events"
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
            "text": {
              "bind": "setting.label"
            }
          },
          {
            "type": "repeat",
            "gap": 1.5,
            "items": {
              "bind": "calendar.events"
            },
            "limit": 7,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 2,
              "children": [
                {
                  "type": "text",
                  "role": "caption",
                  "when": {
                    "bind": "item.allDay"
                  },
                  "text": "All day"
                },
                {
                  "type": "text",
                  "role": "caption",
                  "when": {
                    "op": "not",
                    "arg": {
                      "bind": "item.allDay"
                    }
                  },
                  "text": {
                    "op": "format",
                    "value": {
                      "bind": "item.start"
                    },
                    "style": "time"
                  }
                },
                {
                  "type": "text",
                  "role": "body",
                  "lines": 1,
                  "text": {
                    "bind": "item.title"
                  }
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
                "bind": "calendar.events.0"
              }
            },
            "text": "No upcoming events"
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
            "gap": 2,
            "children": [
              {
                "type": "shape",
                "shape": "circle",
                "fill": "accent"
              },
              {
                "type": "text",
                "role": "caption",
                "text": "Next up"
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
                "when": {
                  "bind": "calendar.events.0.title"
                },
                "text": {
                  "bind": "calendar.events.0.title"
                }
              },
              {
                "type": "spacer"
              },
              {
                "type": "text",
                "role": "caption",
                "when": {
                  "bind": "calendar.events.0.allDay"
                },
                "text": "All day"
              },
              {
                "type": "text",
                "role": "caption",
                "when": {
                  "op": "not",
                  "arg": {
                    "bind": "calendar.events.0.allDay"
                  }
                },
                "text": {
                  "op": "format",
                  "value": {
                    "bind": "calendar.events.0.start"
                  },
                  "style": "time"
                }
              }
            ]
          },
          {
            "type": "text",
            "role": "label",
            "when": {
              "op": "not",
              "arg": {
                "bind": "calendar.events.0"
              }
            },
            "text": "No upcoming events"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '85c0bf82-835b-4840-ac6b-d1b3395e6824' WHERE id = '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47';
