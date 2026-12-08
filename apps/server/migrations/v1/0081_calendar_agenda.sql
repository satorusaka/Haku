-- Calendar 2.2.0 (HA round-out, part 3): a day-grouped agenda on the 4×4 with Days (1, 3 or 7) and Calendars settings, and a series colour per calendar of a calendar set.
-- Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.calendar
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '2.2.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '6b01d3cb-5877-472c-82df-b72d205803a6', '2.2.0', '0db8edd53be688eb38d2cda173eb0f3741482c84880f825d2f3ec5e2c3c8a5ce', $widget$
{
  "formatVersion": 2,
  "key": "haku.calendar",
  "release": "2.2.0",
  "title": "Calendar",
  "inputs": {
    "calendar": {
      "capability": "calendar.events.v1"
    }
  },
  "settings": {
    "label": {
      "kind": "text",
      "label": "Name",
      "default": "Calendar"
    },
    "days": {
      "kind": "choice",
      "label": "Days",
      "choices": [
        {
          "value": "1",
          "label": "1 day"
        },
        {
          "value": "3",
          "label": "3 days"
        },
        {
          "value": "7",
          "label": "7 days"
        }
      ],
      "default": "1"
    },
    "calendars": {
      "kind": "list",
      "label": "Calendars",
      "of": {
        "choices": {
          "from": {
            "input": "calendar",
            "field": "calendars"
          }
        }
      },
      "max": 8,
      "default": null
    }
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
            "type": "repeat",
            "where": {
              "op": "or",
              "args": [
                {
                  "op": "not",
                  "arg": {
                    "bind": "setting.calendars"
                  }
                },
                {
                  "op": "includes",
                  "list": {
                    "bind": "setting.calendars"
                  },
                  "value": {
                    "bind": "item.calendar"
                  }
                }
              ]
            },
            "items": {
              "bind": "calendar.events"
            },
            "limit": 1,
            "template": {
              "type": "stack",
              "axis": "vertical",
              "gap": 1,
              "children": [
                {
                  "type": "text",
                  "role": "title",
                  "lines": 1,
                  "when": {
                    "bind": "item.title"
                  },
                  "text": {
                    "bind": "item.title"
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
                            "bind": "item.title"
                          },
                          {
                            "op": "not",
                            "arg": {
                              "bind": "item.allDay"
                            }
                          }
                        ]
                      },
                      "children": [
                        {
                          "type": "text",
                          "role": "label",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "op": "clamp",
                                "value": {
                                  "op": "format",
                                  "value": {
                                    "bind": "item.start"
                                  },
                                  "style": "dayOffset"
                                },
                                "min": 0,
                                "max": 7
                              },
                              0
                            ]
                          },
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.start"
                            },
                            "style": "day"
                          }
                        },
                        {
                          "type": "text",
                          "role": "label",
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
                          "role": "label",
                          "text": "–"
                        },
                        {
                          "type": "text",
                          "role": "label",
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.end"
                            },
                            "style": "time"
                          }
                        }
                      ]
                    },
                    {
                      "type": "stack",
                      "axis": "horizontal",
                      "gap": 1,
                      "when": {
                        "bind": "item.allDay"
                      },
                      "children": [
                        {
                          "type": "text",
                          "role": "label",
                          "when": {
                            "op": "compare",
                            "cmp": "gt",
                            "args": [
                              {
                                "op": "clamp",
                                "value": {
                                  "op": "format",
                                  "value": {
                                    "bind": "item.start"
                                  },
                                  "style": "dayOffset"
                                },
                                "min": 0,
                                "max": 7
                              },
                              0
                            ]
                          },
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.start"
                            },
                            "style": "day"
                          }
                        },
                        {
                          "type": "text",
                          "role": "label",
                          "text": "All day"
                        }
                      ]
                    },
                    {
                      "type": "text",
                      "role": "label",
                      "lines": 1,
                      "when": {
                        "bind": "item.calendar"
                      },
                      "text": {
                        "bind": "item.calendar"
                      }
                    }
                  ]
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
            "type": "repeat",
            "where": {
              "op": "or",
              "args": [
                {
                  "op": "not",
                  "arg": {
                    "bind": "setting.calendars"
                  }
                },
                {
                  "op": "includes",
                  "list": {
                    "bind": "setting.calendars"
                  },
                  "value": {
                    "bind": "item.calendar"
                  }
                }
              ]
            },
            "items": {
              "bind": "calendar.events"
            },
            "limit": 1,
            "template": {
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
                        "bind": "item.title"
                      },
                      "text": {
                        "bind": "item.title"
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
                                "bind": "item.title"
                              },
                              {
                                "op": "not",
                                "arg": {
                                  "bind": "item.allDay"
                                }
                              }
                            ]
                          },
                          "children": [
                            {
                              "type": "text",
                              "role": "label",
                              "when": {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "op": "clamp",
                                    "value": {
                                      "op": "format",
                                      "value": {
                                        "bind": "item.start"
                                      },
                                      "style": "dayOffset"
                                    },
                                    "min": 0,
                                    "max": 7
                                  },
                                  0
                                ]
                              },
                              "text": {
                                "op": "format",
                                "value": {
                                  "bind": "item.start"
                                },
                                "style": "day"
                              }
                            },
                            {
                              "type": "text",
                              "role": "label",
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
                              "role": "label",
                              "text": "–"
                            },
                            {
                              "type": "text",
                              "role": "label",
                              "text": {
                                "op": "format",
                                "value": {
                                  "bind": "item.end"
                                },
                                "style": "time"
                              }
                            }
                          ]
                        },
                        {
                          "type": "stack",
                          "axis": "horizontal",
                          "gap": 1,
                          "when": {
                            "bind": "item.allDay"
                          },
                          "children": [
                            {
                              "type": "text",
                              "role": "label",
                              "when": {
                                "op": "compare",
                                "cmp": "gt",
                                "args": [
                                  {
                                    "op": "clamp",
                                    "value": {
                                      "op": "format",
                                      "value": {
                                        "bind": "item.start"
                                      },
                                      "style": "dayOffset"
                                    },
                                    "min": 0,
                                    "max": 7
                                  },
                                  0
                                ]
                              },
                              "text": {
                                "op": "format",
                                "value": {
                                  "bind": "item.start"
                                },
                                "style": "day"
                              }
                            },
                            {
                              "type": "text",
                              "role": "label",
                              "text": "All day"
                            }
                          ]
                        },
                        {
                          "type": "text",
                          "role": "label",
                          "lines": 1,
                          "when": {
                            "bind": "item.calendar"
                          },
                          "text": {
                            "bind": "item.calendar"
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
                            "bind": "item.title"
                          },
                          {
                            "op": "not",
                            "arg": {
                              "bind": "item.allDay"
                            }
                          }
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "eq",
                        "args": [
                          {
                            "op": "clamp",
                            "value": {
                              "op": "format",
                              "value": {
                                "bind": "item.start"
                              },
                              "style": "dayOffset"
                            },
                            "min": 0,
                            "max": 7
                          },
                          0
                        ]
                      },
                      {
                        "op": "compare",
                        "cmp": "ne",
                        "args": [
                          {
                            "op": "format",
                            "value": {
                              "bind": "item.start"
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
                          "bind": "item.start"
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
            "where": {
              "op": "and",
              "args": [
                {
                  "op": "compare",
                  "cmp": "lt",
                  "args": [
                    {
                      "op": "clamp",
                      "value": {
                        "op": "format",
                        "value": {
                          "bind": "item.start"
                        },
                        "style": "dayOffset"
                      },
                      "min": 0,
                      "max": 7
                    },
                    {
                      "op": "match",
                      "value": {
                        "bind": "setting.days"
                      },
                      "cases": {
                        "1": 1,
                        "3": 3,
                        "7": 7
                      },
                      "otherwise": 1
                    }
                  ]
                },
                {
                  "op": "or",
                  "args": [
                    {
                      "op": "not",
                      "arg": {
                        "bind": "setting.calendars"
                      }
                    },
                    {
                      "op": "includes",
                      "list": {
                        "bind": "setting.calendars"
                      },
                      "value": {
                        "bind": "item.calendar"
                      }
                    }
                  ]
                }
              ]
            },
            "groupBy": {
              "value": {
                "op": "clamp",
                "value": {
                  "op": "format",
                  "value": {
                    "bind": "item.start"
                  },
                  "style": "dayOffset"
                },
                "min": 0,
                "max": 7
              },
              "heading": {
                "type": "text",
                "role": "caption",
                "text": {
                  "op": "default",
                  "args": [
                    {
                      "op": "match",
                      "value": {
                        "op": "clamp",
                        "value": {
                          "op": "format",
                          "value": {
                            "bind": "item.start"
                          },
                          "style": "dayOffset"
                        },
                        "min": 0,
                        "max": 7
                      },
                      "cases": {
                        "0": "Today"
                      }
                    },
                    {
                      "op": "format",
                      "value": {
                        "bind": "item.start"
                      },
                      "style": "day"
                    }
                  ]
                }
              }
            },
            "items": {
              "bind": "calendar.events"
            },
            "limit": 6,
            "template": {
              "type": "stack",
              "axis": "horizontal",
              "gap": 2,
              "children": [
                {
                  "type": "shape",
                  "shape": "circle",
                  "fill": {
                    "series": {
                      "op": "default",
                      "args": [
                        {
                          "bind": "item.calendarIndex"
                        },
                        0
                      ]
                    }
                  }
                },
                {
                  "type": "stack",
                  "axis": "vertical",
                  "gap": 0,
                  "children": [
                    {
                      "type": "text",
                      "role": "body",
                      "lines": 1,
                      "text": {
                        "bind": "item.title"
                      }
                    },
                    {
                      "type": "text",
                      "role": "label",
                      "color": "secondary",
                      "when": {
                        "bind": "item.allDay"
                      },
                      "text": "All day"
                    },
                    {
                      "type": "stack",
                      "axis": "horizontal",
                      "gap": 1,
                      "when": {
                        "op": "not",
                        "arg": {
                          "bind": "item.allDay"
                        }
                      },
                      "children": [
                        {
                          "type": "text",
                          "role": "label",
                          "color": "secondary",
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
                          "role": "label",
                          "color": "secondary",
                          "text": "–"
                        },
                        {
                          "type": "text",
                          "role": "label",
                          "color": "secondary",
                          "text": {
                            "op": "format",
                            "value": {
                              "bind": "item.end"
                            },
                            "style": "time"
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
                  "type": "text",
                  "role": "label",
                  "color": "secondary",
                  "lines": 1,
                  "when": {
                    "bind": "item.calendar"
                  },
                  "text": {
                    "bind": "item.calendar"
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
            "type": "repeat",
            "where": {
              "op": "or",
              "args": [
                {
                  "op": "not",
                  "arg": {
                    "bind": "setting.calendars"
                  }
                },
                {
                  "op": "includes",
                  "list": {
                    "bind": "setting.calendars"
                  },
                  "value": {
                    "bind": "item.calendar"
                  }
                }
              ]
            },
            "items": {
              "bind": "calendar.events"
            },
            "limit": 1,
            "template": {
              "type": "stack",
              "axis": "vertical",
              "gap": 1,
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
                    }
                  ]
                },
                {
                  "type": "text",
                  "role": "title",
                  "lines": 1,
                  "when": {
                    "bind": "item.title"
                  },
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
    }
  ]
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '6b01d3cb-5877-472c-82df-b72d205803a6' WHERE id = '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47';
