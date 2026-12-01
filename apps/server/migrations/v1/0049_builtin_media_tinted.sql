-- Built-in Media 3.0.0 (ADR-032): always tinted from the artwork under the satin finish, a slate while there is none;
-- the layout stays the Home board's: artwork, NOW PLAYING, title and artist, transport and counting progress.
-- Published revisions keep the version they were published with; new placements use this one.
-- packages/sdk/test/builtins-migration.test.mjs checks the latest seed of each built-in still matches packages/sdk/builtins.
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '3.0.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', 'e5b7c9d1-2f4a-4b6c-8d0e-3a5c7e9f1b42', '3.0.0', '1c05005113cf98a69f208a17efe54366e467fefab2771ed09acedadb849e7145', $widget$
{
  "formatVersion": 2,
  "key": "haku.media",
  "release": "3.0.0",
  "title": "Media",
  "inputs": {
    "media": {
      "capability": "media.playback.v1"
    }
  },
  "settingDefaults": {
    "label": "Now playing"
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'e5b7c9d1-2f4a-4b6c-8d0e-3a5c7e9f1b42' WHERE id = 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73';
