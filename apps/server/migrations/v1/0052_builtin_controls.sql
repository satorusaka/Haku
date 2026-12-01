-- The basic control widgets (ADR-033): Switch, Icon switch, Slider, Stepper, Button, Mode and Readout, bound to the
-- generic control.* capabilities (and sensor.number.v1 for Readout). They replace the Light widget, which stays seeded
-- so published revisions keep rendering; Studio no longer offers it and turns placed Lights into Sliders or Switches.
-- packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still matches packages/sdk/builtins.
-- A built-in must stay active, which a new definition can only be once its version exists.
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601', 'haku.switch');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601', 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f602', '1.0.0', '60d5ad71e74bfd02e2a0b904810bd90ab0db6eb44a2cca2ce6d8cd0222e8baa8', $widget$
{
  "formatVersion": 2,
  "key": "haku.switch",
  "release": "1.0.0",
  "title": "Switch",
  "inputs": {
    "control": {
      "capability": "control.power.v1"
    }
  },
  "settingDefaults": {
    "label": "Switch",
    "icon": "power"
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
                          "bind": "control.isOn"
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
                      "bind": "control.isOn"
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
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
        }
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f602' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611', 'haku.icon-switch');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611', 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f612', '1.0.0', 'c3ec013e8d70a2798926efcabbc01a61854fa865a72ed512e427d921ca109af8', $widget$
{
  "formatVersion": 2,
  "key": "haku.icon-switch",
  "release": "1.0.0",
  "title": "Icon switch",
  "inputs": {
    "control": {
      "capability": "control.power.v1"
    }
  },
  "settingDefaults": {
    "label": "Switch",
    "icon": "plug"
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
                          "bind": "control.isOn"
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
                      "bind": "control.isOn"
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
        "input": "control",
        "action": "setPower",
        "value": {
          "bind": "control.isOn"
        }
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f612' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621', 'haku.slider');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621', 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f622', '1.0.0', '9f2313916c5421cef2dae9fd0bbcf4a790754b23e4c2161414d51e96824dba2a', $widget$
{
  "formatVersion": 2,
  "key": "haku.slider",
  "release": "1.0.0",
  "title": "Slider",
  "inputs": {
    "control": {
      "capability": "control.level.v1"
    }
  },
  "settingDefaults": {
    "label": "Slider",
    "icon": "bulb"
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
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f622' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f631', 'haku.stepper');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f631', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f631', 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f632', '1.0.0', 'ad10f24066c899a8442beb8b9eecb5b7ae23c7f9a8f9a05b34efc13ab9b2ef69', $widget$
{
  "formatVersion": 2,
  "key": "haku.stepper",
  "release": "1.0.0",
  "title": "Stepper",
  "inputs": {
    "control": {
      "capability": "control.number.v1"
    }
  },
  "settingDefaults": {
    "label": "Stepper"
  },
  "layouts": [
    {
      "footprint": "2x1",
      "root": {
        "type": "stepper",
        "axis": "horizontal",
        "limits": {
          "min": {
            "bind": "control.min"
          },
          "max": {
            "bind": "control.max"
          },
          "step": {
            "bind": "control.step"
          }
        },
        "input": "control",
        "action": "setValue",
        "value": {
          "bind": "control.value"
        },
        "min": -1000000,
        "max": 1000000,
        "step": 1
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "stepper",
        "axis": "vertical",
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
        "limits": {
          "min": {
            "bind": "control.min"
          },
          "max": {
            "bind": "control.max"
          },
          "step": {
            "bind": "control.step"
          }
        },
        "input": "control",
        "action": "setValue",
        "value": {
          "bind": "control.value"
        },
        "min": -1000000,
        "max": 1000000,
        "step": 1
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f632' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f631';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641', 'haku.button');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641', 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f642', '1.0.0', 'e2d2c6c636e8bcc1f9796dfbd54bdf1d647e9a470b45b4eca426cbcfb52aaea9', $widget$
{
  "formatVersion": 2,
  "key": "haku.button",
  "release": "1.0.0",
  "title": "Button",
  "inputs": {
    "control": {
      "capability": "control.press.v1"
    }
  },
  "settingDefaults": {
    "label": "Button",
    "icon": "play"
  },
  "layouts": [
    {
      "footprint": "1x1",
      "root": {
        "type": "button",
        "label": {
          "bind": "setting.label"
        },
        "content": [
          {
            "type": "icon",
            "icon": {
              "setting": "icon"
            }
          }
        ],
        "input": "control",
        "action": "press"
      }
    },
    {
      "footprint": "2x1",
      "root": {
        "type": "button",
        "label": {
          "bind": "setting.label"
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
                "type": "text",
                "role": "title",
                "lines": 1,
                "text": {
                  "bind": "setting.label"
                }
              }
            ]
          }
        ],
        "input": "control",
        "action": "press"
      }
    },
    {
      "footprint": "2x2",
      "root": {
        "type": "button",
        "label": {
          "bind": "setting.label"
        },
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
                "lines": 1,
                "text": {
                  "bind": "setting.label"
                }
              }
            ]
          }
        ],
        "input": "control",
        "action": "press"
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f642' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', 'haku.mode');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651', 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f652', '1.0.0', '00ad4ab9a0690db428b084d4c1a07995e2e4ee0f5382bdd9e8a9ec74df552843', $widget$
{
  "formatVersion": 2,
  "key": "haku.mode",
  "release": "1.0.0",
  "title": "Mode",
  "inputs": {
    "control": {
      "capability": "control.mode.v1"
    }
  },
  "settingDefaults": {
    "label": "Mode"
  },
  "layouts": [
    {
      "footprint": "4x1",
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 0,
        "align": "stretch",
        "children": [
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.0"
              }
            },
            "label": {
              "bind": "control.modes.0"
            },
            "accent": true,
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.0"
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "control.mode"
                    },
                    {
                      "bind": "control.modes.0"
                    }
                  ]
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.0"
              }
            },
            "label": {
              "bind": "control.modes.0"
            },
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.0"
                },
                {
                  "op": "not",
                  "arg": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "control.mode"
                      },
                      {
                        "bind": "control.modes.0"
                      }
                    ]
                  }
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.1"
              }
            },
            "label": {
              "bind": "control.modes.1"
            },
            "accent": true,
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.1"
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "control.mode"
                    },
                    {
                      "bind": "control.modes.1"
                    }
                  ]
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.1"
              }
            },
            "label": {
              "bind": "control.modes.1"
            },
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.1"
                },
                {
                  "op": "not",
                  "arg": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "control.mode"
                      },
                      {
                        "bind": "control.modes.1"
                      }
                    ]
                  }
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.2"
              }
            },
            "label": {
              "bind": "control.modes.2"
            },
            "accent": true,
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.2"
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "control.mode"
                    },
                    {
                      "bind": "control.modes.2"
                    }
                  ]
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.2"
              }
            },
            "label": {
              "bind": "control.modes.2"
            },
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.2"
                },
                {
                  "op": "not",
                  "arg": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "control.mode"
                      },
                      {
                        "bind": "control.modes.2"
                      }
                    ]
                  }
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.3"
              }
            },
            "label": {
              "bind": "control.modes.3"
            },
            "accent": true,
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.3"
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "control.mode"
                    },
                    {
                      "bind": "control.modes.3"
                    }
                  ]
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.3"
              }
            },
            "label": {
              "bind": "control.modes.3"
            },
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.3"
                },
                {
                  "op": "not",
                  "arg": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "control.mode"
                      },
                      {
                        "bind": "control.modes.3"
                      }
                    ]
                  }
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.4"
              }
            },
            "label": {
              "bind": "control.modes.4"
            },
            "accent": true,
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.4"
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "control.mode"
                    },
                    {
                      "bind": "control.modes.4"
                    }
                  ]
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          },
          {
            "type": "button",
            "args": {
              "mode": {
                "bind": "control.modes.4"
              }
            },
            "label": {
              "bind": "control.modes.4"
            },
            "when": {
              "op": "and",
              "args": [
                {
                  "bind": "control.modes.4"
                },
                {
                  "op": "not",
                  "arg": {
                    "op": "compare",
                    "cmp": "eq",
                    "args": [
                      {
                        "bind": "control.mode"
                      },
                      {
                        "bind": "control.modes.4"
                      }
                    ]
                  }
                }
              ]
            },
            "input": "control",
            "action": "setMode"
          }
        ]
      }
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f652' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661', 'haku.readout');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661', 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f662', '1.0.0', 'ac405f0d69aab008f9b5af8fc056c7e7b75965b445532f0cbd313afcf61ef545', $widget$
{
  "formatVersion": 2,
  "key": "haku.readout",
  "release": "1.0.0",
  "title": "Readout",
  "inputs": {
    "sensor": {
      "capability": "sensor.number.v1"
    }
  },
  "settingDefaults": {
    "label": "Readout"
  },
  "layouts": [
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
                "type": "value",
                "transition": "numberRoll",
                "unit": {
                  "bind": "sensor.unit"
                },
                "value": {
                  "op": "default",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "sensor.value"
                      },
                      "style": "number",
                      "digits": 1
                    },
                    "—"
                  ]
                }
              },
              {
                "type": "spacer"
              }
            ]
          }
        ]
      }
    },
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
                "type": "value",
                "transition": "numberRoll",
                "unit": {
                  "bind": "sensor.unit"
                },
                "value": {
                  "op": "default",
                  "args": [
                    {
                      "op": "format",
                      "value": {
                        "bind": "sensor.value"
                      },
                      "style": "number",
                      "digits": 1
                    },
                    "—"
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
UPDATE haku_v1.widget_definitions SET active_version_id = 'd1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f662' WHERE id = 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661';

ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
