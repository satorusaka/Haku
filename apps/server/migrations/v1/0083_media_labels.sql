-- Media 4.5.1: Power button and "Playing from" start off, and 6×3, 4×4 and 4×6 share two label lines: title — artist, then the widget's name · where it is playing from.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.media
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', '4.5.1');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73', 'ba4d6531-3af1-4967-a081-86f2d0bfa93a', '4.5.1', '69f4ef13b813779770b47627d518fedfd161773f7571f62e13d827d2fa7c2e71', $widget$
{
  "formatVersion": 2,
  "key": "haku.media",
  "release": "4.5.1",
  "title": "Media",
  "inputs": {
    "media": {
      "capability": "media.playback.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Now playing"
    },
    "powerButton": {
      "kind": "toggle",
      "label": "Power button",
      "default": false
    },
    "sourceLabel": {
      "kind": "toggle",
      "label": "Playing from",
      "default": false
    }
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
        "gap": 1.5,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "id": "thumbnail-row",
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
                "grow": true,
                "align": "stretch",
                "children": [
                  {
                    "type": "spacer"
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 0,
                    "justify": "center",
                    "children": [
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
                    "type": "spacer"
                  },
                  {
                    "type": "spacer"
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
            "id": "track-details",
            "gap": 0,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "overflow": "marquee",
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
                "overflow": "marquee",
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
                "overflow": "marquee",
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
                    },
                    {
                      "bind": "media.artist"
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
            "showTimes": false,
            "placeholder": {
              "op": "or",
              "args": [
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.state"
                    },
                    "idle"
                  ]
                },
                {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.position"
                    },
                    null
                  ]
                },
                {
                  "op": "not",
                  "arg": {
                    "bind": "media.duration"
                  }
                }
              ]
            },
            "position": {
              "bind": "media.position"
            },
            "duration": {
              "bind": "media.duration"
            }
          }
        ]
      }
    },
    {
      "footprint": "4x1",
      "padding": 2.5,
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 3,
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
            "id": "track-details",
            "gap": 0,
            "grow": true,
            "children": [
              {
                "type": "text",
                "role": "title",
                "lines": 1,
                "overflow": "marquee",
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
                "overflow": "marquee",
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
                "overflow": "marquee",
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
                    },
                    {
                      "bind": "media.artist"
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
            "id": "compact-transport",
            "gap": 0,
            "justify": "end",
            "inset": 3,
            "children": [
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
              },
              {
                "type": "button",
                "icon": {
                  "name": "next"
                },
                "when": {
                  "bind": "media.supports.next"
                },
                "disabled": {
                  "op": "compare",
                  "cmp": "eq",
                  "args": [
                    {
                      "bind": "media.state"
                    },
                    "idle"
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
                "axis": "horizontal",
                "gap": 1,
                "align": "start",
                "children": [
                  {
                    "type": "stack",
                    "axis": "vertical",
                    "id": "track-details",
                    "gap": 0,
                    "grow": true,
                    "children": [
                      {
                        "type": "text",
                        "role": "title",
                        "lines": 1,
                        "overflow": "marquee",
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
                        "overflow": "marquee",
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
                        "overflow": "marquee",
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
                            },
                            {
                              "bind": "media.artist"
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
                    "type": "more",
                    "id": "more"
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
                "justify": "center",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "transport",
                    "gap": 0,
                    "justify": "between",
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "previous"
                        },
                        "when": {
                          "bind": "media.supports.previous"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "previous"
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
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "next"
                        },
                        "when": {
                          "bind": "media.supports.next"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "next"
                      }
                    ]
                  }
                ]
              },
              {
                "type": "spacer"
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
                "showTimes": false,
                "placeholder": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.state"
                        },
                        "idle"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.position"
                        },
                        null
                      ]
                    },
                    {
                      "op": "not",
                      "arg": {
                        "bind": "media.duration"
                      }
                    }
                  ]
                },
                "position": {
                  "bind": "media.position"
                },
                "duration": {
                  "bind": "media.duration"
                }
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x4",
      "padding": 4,
      "background": {
        "kind": "image",
        "source": {
          "bind": "media.artwork"
        },
        "scrim": "edges",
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
        "gap": 0,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "horizontal",
            "gap": 2,
            "align": "start",
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "id": "heading",
                "gap": 0.5,
                "grow": true,
                "children": [
                  {
                    "type": "text",
                    "role": "title",
                    "lines": 1,
                    "overflow": "marquee",
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "op": "default",
                          "args": [
                            {
                              "bind": "media.title"
                            },
                            "Nothing playing"
                          ]
                        },
                        {
                          "bind": "media.artist"
                        }
                      ],
                      "separator": " — "
                    }
                  },
                  {
                    "type": "text",
                    "role": "label",
                    "lines": 1,
                    "overflow": "marquee",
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
                    "overflow": "marquee",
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
                          "bind": "setting.sourceLabel"
                        }
                      ]
                    },
                    "text": {
                      "op": "join",
                      "args": [
                        {
                          "bind": "setting.label"
                        },
                        {
                          "op": "default",
                          "args": [
                            {
                              "bind": "media.app"
                            },
                            {
                              "bind": "media.source"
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
                    "lines": 1,
                    "overflow": "marquee",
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
                            "bind": "setting.sourceLabel"
                          }
                        }
                      ]
                    },
                    "text": {
                      "bind": "setting.label"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "horizontal",
                "id": "corner",
                "gap": 0,
                "children": [
                  {
                    "type": "button",
                    "icon": {
                      "name": "power"
                    },
                    "color": "secondary",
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
                    "type": "more",
                    "id": "more"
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
            "gap": 7.5,
            "align": "stretch",
            "children": [
              {
                "type": "stack",
                "axis": "horizontal",
                "id": "player-controls",
                "gap": 1,
                "justify": "center",
                "inset": 2,
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "shuffle",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.shuffle"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "tertiary",
                        "args": {
                          "shuffle": true
                        },
                        "when": {
                          "op": "not",
                          "arg": {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "media.shuffle"
                              },
                              true
                            ]
                          }
                        },
                        "input": "media",
                        "action": "setShuffle"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "accent",
                        "args": {
                          "shuffle": false
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.shuffle"
                            },
                            true
                          ]
                        },
                        "input": "media",
                        "action": "setShuffle"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "transport",
                    "gap": 0,
                    "justify": "between",
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "previous"
                        },
                        "when": {
                          "bind": "media.supports.previous"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "previous"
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
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "next"
                        },
                        "when": {
                          "bind": "media.supports.next"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "next"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "repeat",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.repeat"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "tertiary",
                        "args": {
                          "repeat": "all"
                        },
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "all"
                                ]
                              }
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "one"
                                ]
                              }
                            }
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "one"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "all"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat-one"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "off"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "one"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      }
                    ]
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
                "showTimes": true,
                "placeholder": {
                  "op": "or",
                  "args": [
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.state"
                        },
                        "idle"
                      ]
                    },
                    {
                      "op": "compare",
                      "cmp": "eq",
                      "args": [
                        {
                          "bind": "media.position"
                        },
                        null
                      ]
                    },
                    {
                      "op": "not",
                      "arg": {
                        "bind": "media.duration"
                      }
                    }
                  ]
                },
                "input": "media",
                "seek": "seek",
                "seekable": {
                  "bind": "media.supports.seek"
                },
                "position": {
                  "bind": "media.position"
                },
                "duration": {
                  "bind": "media.duration"
                }
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "6x3",
      "padding": 5,
      "root": {
        "type": "stack",
        "axis": "horizontal",
        "gap": 4,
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
            "grow": true,
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 6,
                "align": "stretch",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 2,
                    "align": "start",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "id": "heading",
                        "gap": 0.5,
                        "grow": true,
                        "children": [
                          {
                            "type": "text",
                            "role": "title",
                            "lines": 1,
                            "overflow": "marquee",
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.title"
                                    },
                                    "Nothing playing"
                                  ]
                                },
                                {
                                  "bind": "media.artist"
                                }
                              ],
                              "separator": " — "
                            }
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "overflow": "marquee",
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
                            "overflow": "marquee",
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
                                  "bind": "setting.sourceLabel"
                                }
                              ]
                            },
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "bind": "setting.label"
                                },
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.app"
                                    },
                                    {
                                      "bind": "media.source"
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
                            "lines": 1,
                            "overflow": "marquee",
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
                                    "bind": "setting.sourceLabel"
                                  }
                                }
                              ]
                            },
                            "text": {
                              "bind": "setting.label"
                            }
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "corner",
                        "gap": 0,
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "power"
                            },
                            "color": "secondary",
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
                            "type": "more",
                            "id": "more"
                          }
                        ]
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
                    "showTimes": true,
                    "placeholder": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "media.duration"
                          }
                        }
                      ]
                    },
                    "input": "media",
                    "seek": "seek",
                    "seekable": {
                      "bind": "media.supports.seek"
                    },
                    "position": {
                      "bind": "media.position"
                    },
                    "duration": {
                      "bind": "media.duration"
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
                "id": "player-controls",
                "gap": 1,
                "justify": "center",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "shuffle",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.shuffle"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "tertiary",
                        "args": {
                          "shuffle": true
                        },
                        "when": {
                          "op": "not",
                          "arg": {
                            "op": "compare",
                            "cmp": "eq",
                            "args": [
                              {
                                "bind": "media.shuffle"
                              },
                              true
                            ]
                          }
                        },
                        "input": "media",
                        "action": "setShuffle"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "shuffle"
                        },
                        "color": "accent",
                        "args": {
                          "shuffle": false
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.shuffle"
                            },
                            true
                          ]
                        },
                        "input": "media",
                        "action": "setShuffle"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "transport",
                    "gap": 0,
                    "justify": "between",
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "previous"
                        },
                        "when": {
                          "bind": "media.supports.previous"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "previous"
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
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "next"
                        },
                        "when": {
                          "bind": "media.supports.next"
                        },
                        "disabled": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        "input": "media",
                        "action": "next"
                      }
                    ]
                  },
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "repeat",
                    "gap": 0,
                    "when": {
                      "bind": "media.supports.repeat"
                    },
                    "children": [
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "tertiary",
                        "args": {
                          "repeat": "all"
                        },
                        "when": {
                          "op": "and",
                          "args": [
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "all"
                                ]
                              }
                            },
                            {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.repeat"
                                  },
                                  "one"
                                ]
                              }
                            }
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "one"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "all"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      },
                      {
                        "type": "button",
                        "icon": {
                          "name": "repeat-one"
                        },
                        "color": "accent",
                        "args": {
                          "repeat": "off"
                        },
                        "when": {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.repeat"
                            },
                            "one"
                          ]
                        },
                        "input": "media",
                        "action": "setRepeat"
                      }
                    ]
                  }
                ]
              },
              {
                "type": "spacer"
              },
              {
                "type": "spacer"
              },
              {
                "type": "slider",
                "id": "volume",
                "presentation": "groove",
                "icons": {
                  "low": {
                    "name": "volume-low"
                  },
                  "high": {
                    "name": "volume-high"
                  }
                },
                "when": {
                  "bind": "media.supports.setVolume"
                },
                "input": "media",
                "action": "setVolume",
                "value": {
                  "bind": "media.volume"
                },
                "min": 0,
                "max": 100,
                "step": 1
              }
            ]
          }
        ]
      }
    },
    {
      "footprint": "4x6",
      "padding": 5,
      "root": {
        "type": "stack",
        "axis": "vertical",
        "gap": 3.5,
        "align": "stretch",
        "children": [
          {
            "type": "stack",
            "axis": "vertical",
            "id": "cover",
            "gap": 0,
            "grow": true,
            "children": [
              {
                "type": "image",
                "fit": "fill",
                "aspect": "square",
                "source": {
                  "bind": "media.artwork"
                }
              }
            ]
          },
          {
            "type": "stack",
            "axis": "vertical",
            "gap": 3.5,
            "align": "stretch",
            "inset": 1,
            "children": [
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 5,
                "align": "stretch",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "gap": 1,
                    "align": "start",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 0,
                        "grow": true,
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "power"
                            },
                            "color": "secondary",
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
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "vertical",
                        "id": "heading",
                        "gap": 0.5,
                        "align": "center",
                        "children": [
                          {
                            "type": "text",
                            "role": "title",
                            "lines": 1,
                            "overflow": "marquee",
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.title"
                                    },
                                    "Nothing playing"
                                  ]
                                },
                                {
                                  "bind": "media.artist"
                                }
                              ],
                              "separator": " — "
                            }
                          },
                          {
                            "type": "text",
                            "role": "label",
                            "lines": 1,
                            "overflow": "marquee",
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
                            "overflow": "marquee",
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
                                  "bind": "setting.sourceLabel"
                                }
                              ]
                            },
                            "text": {
                              "op": "join",
                              "args": [
                                {
                                  "bind": "setting.label"
                                },
                                {
                                  "op": "default",
                                  "args": [
                                    {
                                      "bind": "media.app"
                                    },
                                    {
                                      "bind": "media.source"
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
                            "lines": 1,
                            "overflow": "marquee",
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
                                    "bind": "setting.sourceLabel"
                                  }
                                }
                              ]
                            },
                            "text": {
                              "bind": "setting.label"
                            }
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "gap": 0,
                        "grow": true,
                        "justify": "end",
                        "children": [
                          {
                            "type": "more",
                            "id": "more"
                          }
                        ]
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
                    "showTimes": true,
                    "placeholder": {
                      "op": "or",
                      "args": [
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.state"
                            },
                            "idle"
                          ]
                        },
                        {
                          "op": "compare",
                          "cmp": "eq",
                          "args": [
                            {
                              "bind": "media.position"
                            },
                            null
                          ]
                        },
                        {
                          "op": "not",
                          "arg": {
                            "bind": "media.duration"
                          }
                        }
                      ]
                    },
                    "input": "media",
                    "seek": "seek",
                    "seekable": {
                      "bind": "media.supports.seek"
                    },
                    "position": {
                      "bind": "media.position"
                    },
                    "duration": {
                      "bind": "media.duration"
                    }
                  }
                ]
              },
              {
                "type": "stack",
                "axis": "vertical",
                "gap": 6,
                "align": "stretch",
                "children": [
                  {
                    "type": "stack",
                    "axis": "horizontal",
                    "id": "player-controls",
                    "gap": 1,
                    "justify": "center",
                    "children": [
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "shuffle",
                        "gap": 0,
                        "when": {
                          "bind": "media.supports.shuffle"
                        },
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "shuffle"
                            },
                            "color": "tertiary",
                            "args": {
                              "shuffle": true
                            },
                            "when": {
                              "op": "not",
                              "arg": {
                                "op": "compare",
                                "cmp": "eq",
                                "args": [
                                  {
                                    "bind": "media.shuffle"
                                  },
                                  true
                                ]
                              }
                            },
                            "input": "media",
                            "action": "setShuffle"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "shuffle"
                            },
                            "color": "accent",
                            "args": {
                              "shuffle": false
                            },
                            "when": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.shuffle"
                                },
                                true
                              ]
                            },
                            "input": "media",
                            "action": "setShuffle"
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "transport",
                        "gap": 0,
                        "justify": "between",
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "previous"
                            },
                            "when": {
                              "bind": "media.supports.previous"
                            },
                            "disabled": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.state"
                                },
                                "idle"
                              ]
                            },
                            "input": "media",
                            "action": "previous"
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
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "next"
                            },
                            "when": {
                              "bind": "media.supports.next"
                            },
                            "disabled": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.state"
                                },
                                "idle"
                              ]
                            },
                            "input": "media",
                            "action": "next"
                          }
                        ]
                      },
                      {
                        "type": "stack",
                        "axis": "horizontal",
                        "id": "repeat",
                        "gap": 0,
                        "when": {
                          "bind": "media.supports.repeat"
                        },
                        "children": [
                          {
                            "type": "button",
                            "icon": {
                              "name": "repeat"
                            },
                            "color": "tertiary",
                            "args": {
                              "repeat": "all"
                            },
                            "when": {
                              "op": "and",
                              "args": [
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.repeat"
                                      },
                                      "all"
                                    ]
                                  }
                                },
                                {
                                  "op": "not",
                                  "arg": {
                                    "op": "compare",
                                    "cmp": "eq",
                                    "args": [
                                      {
                                        "bind": "media.repeat"
                                      },
                                      "one"
                                    ]
                                  }
                                }
                              ]
                            },
                            "input": "media",
                            "action": "setRepeat"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "repeat"
                            },
                            "color": "accent",
                            "args": {
                              "repeat": "one"
                            },
                            "when": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.repeat"
                                },
                                "all"
                              ]
                            },
                            "input": "media",
                            "action": "setRepeat"
                          },
                          {
                            "type": "button",
                            "icon": {
                              "name": "repeat-one"
                            },
                            "color": "accent",
                            "args": {
                              "repeat": "off"
                            },
                            "when": {
                              "op": "compare",
                              "cmp": "eq",
                              "args": [
                                {
                                  "bind": "media.repeat"
                                },
                                "one"
                              ]
                            },
                            "input": "media",
                            "action": "setRepeat"
                          }
                        ]
                      }
                    ]
                  },
                  {
                    "type": "slider",
                    "id": "volume",
                    "presentation": "groove",
                    "icons": {
                      "low": {
                        "name": "volume-low"
                      },
                      "high": {
                        "name": "volume-high"
                      }
                    },
                    "when": {
                      "bind": "media.supports.setVolume"
                    },
                    "input": "media",
                    "action": "setVolume",
                    "value": {
                      "bind": "media.volume"
                    },
                    "min": 0,
                    "max": 100,
                    "step": 1
                  }
                ]
              }
            ]
          }
        ]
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
            "input": "media",
            "action": "setPower",
            "value": {
              "bind": "media.isOn"
            },
            "when": {
              "bind": "media.supports.setPower"
            }
          },
          {
            "kind": "level",
            "label": "Volume",
            "input": "media",
            "action": "setVolume",
            "value": {
              "bind": "media.volume"
            },
            "min": 0,
            "max": 100,
            "step": 1,
            "unit": "%",
            "when": {
              "bind": "media.supports.setVolume"
            }
          }
        ]
      },
      {
        "label": "Source",
        "rows": [
          {
            "kind": "choice",
            "label": "Source",
            "input": "media",
            "action": "setSource",
            "value": {
              "bind": "media.source"
            },
            "options": {
              "bind": "media.sources"
            }
          }
        ],
        "when": {
          "bind": "media.supports.source"
        }
      },
      {
        "rows": [
          {
            "kind": "toggle",
            "label": "Shuffle",
            "input": "media",
            "action": "setShuffle",
            "value": {
              "bind": "media.shuffle"
            },
            "icon": "shuffle"
          }
        ],
        "when": {
          "bind": "media.supports.shuffle"
        }
      },
      {
        "label": "Repeat",
        "rows": [
          {
            "kind": "choice",
            "label": "Repeat",
            "input": "media",
            "action": "setRepeat",
            "value": {
              "bind": "media.repeat"
            },
            "options": {
              "bind": "media.repeatModes"
            },
            "labels": {
              "off": "Off",
              "all": "All",
              "one": "One"
            },
            "icons": {
              "off": "repeat",
              "all": "repeat",
              "one": "repeat-one"
            }
          }
        ],
        "when": {
          "bind": "media.supports.repeat"
        }
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'ba4d6531-3af1-4967-a081-86f2d0bfa93a' WHERE id = 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73';
