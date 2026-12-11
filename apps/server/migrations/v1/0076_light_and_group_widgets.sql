-- Lights and groups (ADR-033 amendment). Add the Light and Warmth widgets for light.control.v1, and release Switch, Icon switch and Slider 1.2.0 with the group members drawer.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.lamp,haku.warmth,haku.switch,haku.icon-switch,haku.slider --new haku.lamp,haku.warmth
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('20dbae79-7f15-4894-af85-98a561206db0', 'haku.lamp');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('20dbae79-7f15-4894-af85-98a561206db0', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('20dbae79-7f15-4894-af85-98a561206db0', '076f60a6-5f6b-42db-a859-0ba4cbcc45f7', '1.0.0', 'cf29b1820cf92e92d93fbc9c349ee54cc6703273450fd7b5ed8f4f22e6d92554', $widget$
{
  "formatVersion": 2,
  "key": "haku.lamp",
  "release": "1.0.0",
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
      "default": "bulb"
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
            "icon": "bulb"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '076f60a6-5f6b-42db-a859-0ba4cbcc45f7' WHERE id = '20dbae79-7f15-4894-af85-98a561206db0';
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('5d56a140-83ce-473f-aac4-ccc9d1d4c478', 'haku.warmth');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('5d56a140-83ce-473f-aac4-ccc9d1d4c478', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('5d56a140-83ce-473f-aac4-ccc9d1d4c478', '459604d7-eab4-41d1-beb7-995ed68c2c8d', '1.0.0', '978b4d191f4e2b7d86bb6abb04e25902bb53f25040f68df98fa01aaaeb5644c9', $widget$
{
  "formatVersion": 2,
  "key": "haku.warmth",
  "release": "1.0.0",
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
      "default": "sun"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '459604d7-eab4-41d1-beb7-995ed68c2c8d' WHERE id = '5d56a140-83ce-473f-aac4-ccc9d1d4c478';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601', 'f0b374b1-0289-4932-829b-56c699aaf5de', '1.2.0', 'd39d363a3b4dd06f0fa2940db1023c73fc4b99355813da4943088a20a2fe861b', $widget$
{
  "formatVersion": 2,
  "key": "haku.switch",
  "release": "1.2.0",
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
      "default": "power"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'f0b374b1-0289-4932-829b-56c699aaf5de' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611', '0d85158a-36f0-49ab-984d-1bf8f7dd975d', '1.2.0', '81dd65ce0b270f4a360bf296f3a7eecc5ba3bd8e3745beff47ec57d89a790305', $widget$
{
  "formatVersion": 2,
  "key": "haku.icon-switch",
  "release": "1.2.0",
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
      "default": "plug"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '0d85158a-36f0-49ab-984d-1bf8f7dd975d' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611';
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621', '1.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621', '4a72278b-4dff-46c0-975c-386c6ee71969', '1.2.0', '1d400d7f16d36a0a725fd813c45f647d1cdcdaeb72579686194a64756ec4f5f5', $widget$
{
  "formatVersion": 2,
  "key": "haku.slider",
  "release": "1.2.0",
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
      "default": "bulb"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '4a72278b-4dff-46c0-975c-386c6ee71969' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621';
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
