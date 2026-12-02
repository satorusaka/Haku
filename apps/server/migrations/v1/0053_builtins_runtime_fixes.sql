-- Built-ins from the runtime fix pass. Climate 1.1.0: the 4×2 state line shows the unit's HVAC mode (its state) instead
-- of hvac_action, since many units report idle while they run, and the widget's status (No reply, Stale) takes that line
-- while there is one. Media 4.1.0: the status takes the artist's line. Published revisions keep the version they were
-- published with; new publications use these. packages/sdk/test/builtins-migration.test.mjs checks the latest seed of
-- each built-in still matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19', '3881738a-f63c-458c-8aaf-59f16e0f5113', '1.1.0', 'dc339cdf2c1a79199769c5ed42d0f767335abb9fae0c944941d482e29262e1a7', $widget$
{
  "formatVersion": 2,
  "key": "haku.climate",
  "release": "1.1.0",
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
                              "bind": "climate.current"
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
                              "bind": "climate.current"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '3881738a-f63c-458c-8aaf-59f16e0f5113' WHERE id = 'c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '4.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', 'e12ecb3d-83a1-4d4e-b461-8a3c23d00d8d', '4.1.0', '0c6be05880be77dd6a304646f899952c7ecf346c3af80089cd6dbe733ae50993', $widget$
{
  "formatVersion": 2,
  "key": "haku.media",
  "release": "4.1.0",
  "title": "Media",
  "inputs": {
    "media": {
      "capability": "media.playback.v1"
    }
  },
  "settingDefaults": {
    "label": "Now playing",
    "powerButton": true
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
        "gap": 2,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "start",
            "children": [
              {
                "type": "image",
                "fit": "fill",
                "source": {
                  "bind": "media.artwork"
                }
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
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 2,
                    "children": [
                      {
                        "type": "icon",
                        "icon": {
                          "name": "speaker"
                        }
                      },
                      {
                        "type": "text",
                        "role": "label",
                        "lines": 1,
                        "color": "primary",
                        "text": {
                          "bind": "setting.label"
                        }
                      }
                    ]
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
                            }
                          ]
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
      "background": {
        "kind": "image",
        "source": {
          "bind": "media.artwork"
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
      },
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "children": [
              {
                "type": "icon",
                "icon": {
                  "name": "speaker"
                }
              },
              {
                "type": "text",
                "role": "label",
                "lines": 1,
                "color": "primary",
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
            "type": "stack",
            "axis": "vertical",
            "gap": 1,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 2,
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
            "gap": 1,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "power"
                },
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
              },
              {
                "type": "spacer"
              },
              {
                "type": "spacer"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'e12ecb3d-83a1-4d4e-b461-8a3c23d00d8d' WHERE id = 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73';
