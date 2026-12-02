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
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '3.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '1d62b8f3-5c9e-4a2b-8d4f-8e3c6a9b2f72', '3.1.0', '70cb5d04a955ede7b6b36b7be4809b77d11a2dcdc4221df483342e7f22f2ad53', $widget$
{
  "formatVersion": 2,
  "key": "haku.clock",
  "release": "3.1.0",
  "title": "Clock",
  "inputs": {},
  "settingDefaults": {
    "label": "Clock",
    "caption": "",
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
            "when": {
              "bind": "setting.caption"
            },
            "text": {
              "bind": "setting.caption"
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
            "when": {
              "bind": "setting.caption"
            },
            "text": {
              "bind": "setting.caption"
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
            "when": {
              "bind": "setting.caption"
            },
            "text": {
              "bind": "setting.caption"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '1d62b8f3-5c9e-4a2b-8d4f-8e3c6a9b2f72' WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', '3.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', '2e73c9a4-6d0f-4b3c-9e5a-9f4d7b0c3a83', '3.1.0', 'fce0ac0c1aade4c9de1d10eecf816886d849795ddb2646dfb4d1405128e96127', $widget$
{
  "formatVersion": 2,
  "key": "haku.date",
  "release": "3.1.0",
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
        "axis": "horizontal",
        "gap": 3,
        "align": "center",
        "children": [
          {
            "type": "date",
            "style": "day"
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0.5,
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '2e73c9a4-6d0f-4b3c-9e5a-9f4d7b0c3a83' WHERE id = '5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '4.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '4a95e1c6-8f2b-4d5e-9a7c-1b6f9d2e5ca5', '4.0.0', '46610f3556b444aef2c81b539c1220184718e4d1987ea88140a60b4c795c74f0', $widget$
{
  "formatVersion": 2,
  "key": "haku.media",
  "release": "4.0.0",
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '4a95e1c6-8f2b-4d5e-9a7c-1b6f9d2e5ca5' WHERE id = 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '2.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '5ba6f2d7-9a3c-4e6f-8b8d-2c7a0e3f6db6', '2.1.0', '67c30a36789ca6c30c2829c017e044e59afe29be032024c9602eb341f77565e7', $widget$
{
  "formatVersion": 2,
  "key": "haku.calendar",
  "release": "2.1.0",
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '5ba6f2d7-9a3c-4e6f-8b8d-2c7a0e3f6db6' WHERE id = '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '1.1.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31', '7dc8b4f9-1c5e-4a8b-8d0f-4e9c2a5b8fd8', '1.1.0', '42ab1f6ffb4cbabce46a4d8376b8487d41c549cb0dc53ddfe2f36dcb3647b12f', $widget$
{
  "formatVersion": 2,
  "key": "haku.weather",
  "release": "1.1.0",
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '7dc8b4f9-1c5e-4a8b-8d0f-4e9c2a5b8fd8' WHERE id = 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31';
