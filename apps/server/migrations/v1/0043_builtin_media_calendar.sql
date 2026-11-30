-- Built-in Media and Calendar widgets (HAK-133) for media.playback.v1 and calendar.events.v1, so a page can hold the
-- player or calendar that Smart rotate brings forward (ADR-026). Plain versions; visual polish is HAK-119.
-- packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still matches packages/sdk/builtins.
-- A built-in must stay active, which a new definition can only be once its version exists.
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', 'haku.media');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', 'e1c8a5f2-7b39-4d06-9e4a-2f6b8d1c3e95', '1.0.0', '3105938e929b611e3e53e0f7986ede9b0e4d7396ccbd4f6d53084fbc62d83360', $widget$
{
  "formatVersion": 2,
  "key": "haku.media",
  "release": "1.0.0",
  "title": "Media",
  "inputs": {
    "media": {
      "capability": "media.playback.v1"
    }
  },
  "settingDefaults": {
    "label": "Media"
  },
  "layouts": [
    {
      "footprint": "2x2",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "justify": "between",
        "children": [
          {
            "type": "text",
            "role": "label",
            "text": {
              "bind": "setting.label"
            }
          },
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
            "role": "body",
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
          },
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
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
            "justify": "between",
            "children": [
              {
                "type": "text",
                "role": "label",
                "text": {
                  "bind": "setting.label"
                }
              },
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
                "role": "body",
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
              },
              {
                "type": "stack",
                "axis": "horizontal",
                "gap": 2,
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
        ]
      }
    },
    {
      "footprint": "4x4",
      "root": {
        "type": "stack",
        "axis": "vertical",
        "justify": "between",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 3,
            "align": "start",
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
                "children": [
                  {
                    "type": "text",
                    "role": "label",
                    "text": {
                      "bind": "setting.label"
                    }
                  },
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
                    "role": "body",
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
                  },
                  {
                    "type": "text",
                    "role": "caption",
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
                      "bind": "media.album"
                    }
                  }
                ]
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
                  "name": "previous"
                },
                "label": "Previous",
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
                "label": "Play",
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
                "label": "Pause",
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
                "label": "Next",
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
        "justify": "between",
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
            "type": "stack",
            "axis": "horizontal",
            "children": [
              {
                "type": "button",
                "icon": {
                  "name": "play"
                },
                "label": "Play",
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
                "label": "Pause",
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
UPDATE haku_v1.widget_definitions SET active_version_id = 'e1c8a5f2-7b39-4d06-9e4a-2f6b8d1c3e95' WHERE id = 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', 'haku.calendar');
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '1.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', 'a3e7c1d9-5f28-4a6b-8d0c-7e9f2b4a6c18', '1.0.0', 'a383c6eb10061060785235c13ade707fca4f727b4e410c56123b3da8a5a781f3', $widget$
{
  "formatVersion": 2,
  "key": "haku.calendar",
  "release": "1.0.0",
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
        "children": [
          {
            "type": "text",
            "role": "label",
            "text": {
              "bind": "setting.label"
            }
          },
          {
            "type": "text",
            "role": "title",
            "lines": 2,
            "when": {
              "bind": "calendar.events.0.title"
            },
            "text": {
              "bind": "calendar.events.0.title"
            }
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
              "style": "relative"
            }
          },
          {
            "type": "text",
            "role": "body",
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
        "children": [
          {
            "type": "text",
            "role": "label",
            "text": {
              "bind": "setting.label"
            }
          },
          {
            "type": "repeat",
            "gap": 1,
            "items": {
              "bind": "calendar.events"
            },
            "limit": 3,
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
            "role": "body",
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
        "children": [
          {
            "type": "text",
            "role": "label",
            "text": {
              "bind": "setting.label"
            }
          },
          {
            "type": "repeat",
            "gap": 1,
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
            "role": "body",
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
        "axis": "horizontal",
        "justify": "between",
        "children": [
          {
            "type": "text",
            "role": "body",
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
          },
          {
            "type": "text",
            "role": "body",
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
UPDATE haku_v1.widget_definitions SET active_version_id = 'a3e7c1d9-5f28-4a6b-8d0c-7e9f2b4a6c18' WHERE id = '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47';

ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
