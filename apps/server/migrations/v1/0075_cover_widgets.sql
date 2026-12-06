-- Covers (ADR-033 amendment). Add the Blind, Cover and Garage door widgets for cover.position.v1.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.blind,haku.cover,haku.garage --new haku.blind,haku.cover,haku.garage
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('ebfd7706-261a-4654-9759-bf54b6f19097', 'haku.blind');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('ebfd7706-261a-4654-9759-bf54b6f19097', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('ebfd7706-261a-4654-9759-bf54b6f19097', '2611cfe8-4729-4786-b305-550f8b26a184', '1.0.0', 'd9790bf03d85d6370bbf325c7e97f86cdcae8a53107c73880fc3a20a030688b6', $widget$
{
  "formatVersion": 2,
  "key": "haku.blind",
  "release": "1.0.0",
  "title": "Blind",
  "inputs": {
    "cover": {
      "capability": "cover.position.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Blind"
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "slider",
        "axis": "vertical",
        "presentation": "slats",
        "stop": {
          "action": "stop",
          "when": {
            "op": "and",
            "args": [
              {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "opening"
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "closing"
                    ]
                  }
                ]
              },
              {
                "bind": "cover.supports.stop"
              }
            ]
          }
        },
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
              }
            ]
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "children": [
              {
                "type": "value",
                "transition": "numberRoll",
                "value": {
                  "op": "format",
                  "value": {
                    "bind": "cover.position"
                  },
                  "style": "percent"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Opening"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closing"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "open"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Open"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
              }
            ]
          }
        ],
        "input": "cover",
        "action": "setPosition",
        "value": {
          "bind": "cover.position"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    },
    {
      "footprint": "2x4",
      "root": {
        "type": "slider",
        "axis": "vertical",
        "presentation": "slats",
        "stop": {
          "action": "stop",
          "when": {
            "op": "and",
            "args": [
              {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "opening"
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "closing"
                    ]
                  }
                ]
              },
              {
                "bind": "cover.supports.stop"
              }
            ]
          }
        },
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
              }
            ]
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 0,
            "children": [
              {
                "type": "value",
                "transition": "numberRoll",
                "value": {
                  "op": "format",
                  "value": {
                    "bind": "cover.position"
                  },
                  "style": "percent"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Opening"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closing"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "open"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Open"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
              }
            ]
          }
        ],
        "input": "cover",
        "action": "setPosition",
        "value": {
          "bind": "cover.position"
        },
        "min": 0,
        "max": 100,
        "step": 1
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '2611cfe8-4729-4786-b305-550f8b26a184' WHERE id = 'ebfd7706-261a-4654-9759-bf54b6f19097';
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('013229ab-5c08-4049-b3cc-f1e99d8c0e1a', 'haku.cover');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('013229ab-5c08-4049-b3cc-f1e99d8c0e1a', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('013229ab-5c08-4049-b3cc-f1e99d8c0e1a', '1a4d10d2-888b-4421-8563-dfeac1c6ee7f', '1.0.0', '9dc956075cb79c8376593330d2558fea89fb7143bfb6047551b148336eeac341', $widget$
{
  "formatVersion": 2,
  "key": "haku.cover",
  "release": "1.0.0",
  "title": "Cover",
  "inputs": {
    "cover": {
      "capability": "cover.position.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Cover"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "blinds"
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
            "type": "icon",
            "chip": true,
            "icon": {
              "setting": "icon"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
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
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            100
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
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    },
                    "open"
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
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "or",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "ne",
                                "args": [
                                  {
                                    "bind": "cover.position"
                                  },
                                  null
                                ]
                              }
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "cover.position"
                                },
                                100
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Open"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
              }
            ]
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop",
                "grow": true
              },
              {
                "type": "button",
                "icon": {
                  "name": "chevron-up"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.open"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "opening"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "open",
                "grow": true
              },
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop",
                "grow": true
              },
              {
                "type": "button",
                "icon": {
                  "name": "chevron-down"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.close"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "closing"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "close",
                "grow": true
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 3,
        "children": [
          {
            "type": "icon",
            "chip": true,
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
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
                      "op": "and",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "ne",
                          "args": [
                            {
                              "bind": "cover.position"
                            },
                            100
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
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    },
                    "open"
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
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "cover.state"
                            },
                            "open"
                          ]
                        },
                        {
                          "op": "or",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "ne",
                                "args": [
                                  {
                                    "bind": "cover.position"
                                  },
                                  null
                                ]
                              }
                            },
                            {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "cover.position"
                                },
                                100
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Open"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
              }
            ]
          },
          {
            "type": "spacer"
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop"
              },
              {
                "type": "button",
                "icon": {
                  "name": "chevron-up"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.open"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "opening"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "open"
              },
              {
                "type": "button",
                "icon": {
                  "name": "stop"
                },
                "presentation": "pill",
                "accent": true,
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    },
                    {
                      "bind": "cover.supports.stop"
                    }
                  ]
                },
                "input": "cover",
                "action": "stop"
              },
              {
                "type": "button",
                "icon": {
                  "name": "chevron-down"
                },
                "presentation": "pill",
                "when": {
                  "op": "and",
                  "args": [
                    {
                      "bind": "cover.supports.close"
                    },
                    {
                      "op": "not",
                      "arg": {
                        "op": "and",
                        "args": [
                          {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "cover.state"
                              },
                              "closing"
                            ]
                          },
                          {
                            "bind": "cover.supports.stop"
                          }
                        ]
                      }
                    }
                  ]
                },
                "input": "cover",
                "action": "close"
              }
            ]
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '1a4d10d2-888b-4421-8563-dfeac1c6ee7f' WHERE id = '013229ab-5c08-4049-b3cc-f1e99d8c0e1a';
INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('708a4f70-e180-47ed-8378-43a8252d16c4', 'haku.garage');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('708a4f70-e180-47ed-8378-43a8252d16c4', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('708a4f70-e180-47ed-8378-43a8252d16c4', 'b2d25b2c-e7f2-4b8a-9a5e-eb7a49dda452', '1.0.0', '412f3601aec26245e9bbf906cbcbd79e3ea381a7c70c80a94ee2372972966840', $widget$
{
  "formatVersion": 2,
  "key": "haku.garage",
  "release": "1.0.0",
  "title": "Garage door",
  "inputs": {
    "cover": {
      "capability": "cover.position.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Garage"
    },
    "icon": {
      "kind": "icon",
      "label": "Icon",
      "default": "garage"
    }
  },
  "container": {
    "attention": {
      "op": "compare",
      "cmp": "eq",
      "args": [
        {
          "bind": "cover.state"
        },
        "open"
      ]
    }
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "button",
        "actionCases": {
          "value": {
            "bind": "cover.state"
          },
          "cases": {
            "open": "close",
            "opening": "stop",
            "closing": "stop"
          }
        },
        "label": {
          "op": "join",
          "args": [
            {
              "op": "match",
              "value": {
                "bind": "cover.state"
              },
              "cases": {
                "closed": "Open",
                "open": "Close",
                "opening": "Stop",
                "closing": "Stop"
              }
            },
            {
              "bind": "setting.label"
            }
          ],
          "separator": " "
        },
        "content": [
          {
            "type": "icon",
            "chip": true,
            "when": {
              "op": "not",
              "arg": {
                "op": "or",
                "args": [
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "opening"
                    ]
                  },
                  {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "cover.state"
                      },
                      "closing"
                    ]
                  }
                ]
              }
            },
            "icon": {
              "setting": "icon"
            }
          },
          {
            "type": "overlay",
            "when": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "opening"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "closing"
                  ]
                }
              ]
            },
            "children": [
              {
                "type": "icon",
                "chip": true,
                "fill": true,
                "when": {
                  "bind": "cover.supports.stop"
                },
                "icon": {
                  "name": "stop"
                }
              },
              {
                "type": "icon",
                "chip": true,
                "when": {
                  "op": "not",
                  "arg": {
                    "bind": "cover.supports.stop"
                  }
                },
                "icon": {
                  "setting": "icon"
                }
              },
              {
                "type": "ring",
                "indeterminate": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.position"
                    },
                    null
                  ]
                },
                "value": {
                  "bind": "cover.position"
                }
              }
            ]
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "open"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Open",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.since"
                      },
                      "style": "elapsed"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
                    }
                  ],
                  "separator": " · "
                }
              }
            ]
          }
        ],
        "input": "cover",
        "action": "open"
      }
    },
    {
      "footprint": "4x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 3,
        "children": [
          {
            "type": "icon",
            "chip": true,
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closed"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": "Closed"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "open"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Open",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.since"
                      },
                      "style": "elapsed"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Opening",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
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
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                "lines": 1,
                "text": {
                  "op": "join",
                  "args": [
                    "Closing",
                    {
                      "op": "format",
                      "value": {
                        "bind": "cover.position"
                      },
                      "style": "percent"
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
            "type": "button",
            "label": "Open",
            "icon": {
              "name": "chevron-up"
            },
            "presentation": "pill",
            "when": {
              "op": "and",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "closed"
                  ]
                },
                {
                  "bind": "cover.supports.open"
                }
              ]
            },
            "input": "cover",
            "action": "open"
          },
          {
            "type": "button",
            "label": "Close",
            "icon": {
              "name": "chevron-down"
            },
            "presentation": "pill",
            "when": {
              "op": "and",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "cover.state"
                    },
                    "open"
                  ]
                },
                {
                  "bind": "cover.supports.close"
                }
              ]
            },
            "input": "cover",
            "action": "close"
          },
          {
            "type": "button",
            "label": "Stop",
            "icon": {
              "name": "stop"
            },
            "presentation": "pill",
            "accent": true,
            "when": {
              "op": "and",
              "args": [
                {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "opening"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "cover.state"
                        },
                        "closing"
                      ]
                    }
                  ]
                },
                {
                  "bind": "cover.supports.stop"
                }
              ]
            },
            "input": "cover",
            "action": "stop"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'b2d25b2c-e7f2-4b8a-9a5e-eb7a49dda452' WHERE id = '708a4f70-e180-47ed-8378-43a8252d16c4';
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
