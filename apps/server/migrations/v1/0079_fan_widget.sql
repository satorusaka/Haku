-- Fans (ADR-033 amendment). Add the Fan widget for fan.control.v1.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.fan --new haku.fan
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('8f12c21a-fb74-4c00-babf-10937e9f308d', 'haku.fan');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('8f12c21a-fb74-4c00-babf-10937e9f308d', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('8f12c21a-fb74-4c00-babf-10937e9f308d', '9959d0ff-72ba-4a4f-bbce-8a37b1a924bf', '1.0.0', '06270e872a58b4f4718b10fecc1ead3c9ae89ff432fa4b49d5f7232dca2e05fe', $widget$
{
  "formatVersion": 2,
  "key": "haku.fan",
  "release": "1.0.0",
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
      "default": "fan"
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
            "icon": "fan"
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
            "icon": "swing-horizontal",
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
              "forward": "arrow-right",
              "reverse": "arrow-left"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '9959d0ff-72ba-4a4f-bbce-8a37b1a924bf' WHERE id = '8f12c21a-fb74-4c00-babf-10937e9f308d';
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
