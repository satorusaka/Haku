-- Calendar 2.3.0 and the end of calendar sets. A Calendar widget now binds up to 8 calendars itself (a multi-resource
-- input, `multiple: { max: 8, mode: 'combine' }`), and the server combines their reports, so calendar sets and their
-- built-in connection go away. A widget bound to a set is bound to the set's calendars instead, in the set's order, in
-- drafts and in published revisions alike, so displays keep showing the same events without republishing. The Calendars
-- setting (hide calendars by name) is gone too: picking the calendars replaces it.

-- Each set's resource, and its calendars in order.
CREATE TEMPORARY TABLE pg_temp.set_calendars ON COMMIT DROP AS
SELECT resource.id AS set_resource_id,
  jsonb_agg(to_jsonb(source.resource_id::text) ORDER BY source.position) AS calendars,
  array_agg(source.resource_id ORDER BY source.position) AS calendar_ids
FROM haku_v1.resources AS resource
JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.kind = 'calendar-sets'
JOIN haku_v1.calendar_set_sources AS source ON source.set_id::text = resource.external_key
GROUP BY resource.id;

CREATE FUNCTION pg_temp.without_sets(document jsonb, calendar_definition text) RETURNS jsonb LANGUAGE sql AS $fn$
  SELECT CASE WHEN jsonb_typeof(document -> 'pages') <> 'array' THEN document ELSE jsonb_set(document, '{pages}', COALESCE((
    SELECT jsonb_agg(CASE WHEN jsonb_typeof(page -> 'widgets') <> 'array' THEN page ELSE jsonb_set(page, '{widgets}', COALESCE((
      SELECT jsonb_agg(
        jsonb_set(
          CASE WHEN widget ->> 'definitionId' = calendar_definition AND jsonb_typeof(widget -> 'settings') = 'object'
            THEN jsonb_set(widget, '{settings}', (widget -> 'settings') - 'calendars') ELSE widget END,
          '{bindings}', COALESCE((
            SELECT jsonb_object_agg(binding.key, COALESCE(sets.calendars, binding.value))
            FROM jsonb_each(CASE WHEN jsonb_typeof(widget -> 'bindings') = 'object' THEN widget -> 'bindings' ELSE '{}'::jsonb END) AS binding
            LEFT JOIN pg_temp.set_calendars AS sets ON jsonb_typeof(binding.value) = 'string' AND sets.set_resource_id::text = binding.value #>> '{}'
          ), '{}'::jsonb))
        ORDER BY widget_index)
      FROM jsonb_array_elements(page -> 'widgets') WITH ORDINALITY AS widgets(widget, widget_index)
    ), '[]'::jsonb)) END ORDER BY page_index)
    FROM jsonb_array_elements(document -> 'pages') WITH ORDINALITY AS pages(page, page_index)
  ), '[]'::jsonb)) END
$fn$;

UPDATE haku_v1.display_drafts
  SET document = pg_temp.without_sets(document, '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47'), version = version + 1
  WHERE document::text LIKE '%"calendars"%'
    OR EXISTS (SELECT 1 FROM pg_temp.set_calendars WHERE document::text LIKE '%' || set_resource_id::text || '%');
UPDATE haku_v1.display_revisions
  SET document = pg_temp.without_sets(document, '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47')
  WHERE document::text LIKE '%"calendars"%'
    OR EXISTS (SELECT 1 FROM pg_temp.set_calendars WHERE document::text LIKE '%' || set_resource_id::text || '%');

-- Published bindings follow: a set's row becomes one row per calendar, numbered by its place in the set.
CREATE TEMPORARY TABLE pg_temp.set_bindings ON COMMIT DROP AS
SELECT binding.display_id, binding.revision_id, binding.instance_id, binding.input_key, sets.calendar_ids
FROM haku_v1.display_revision_bindings AS binding
JOIN pg_temp.set_calendars AS sets ON sets.set_resource_id = binding.resource_id;
DELETE FROM haku_v1.display_revision_bindings AS binding
  USING pg_temp.set_bindings AS old
  WHERE binding.display_id = old.display_id AND binding.revision_id = old.revision_id
    AND binding.instance_id = old.instance_id AND binding.input_key = old.input_key;
INSERT INTO haku_v1.display_revision_bindings (display_id, revision_id, instance_id, input_key, position, resource_id, capability, actions)
SELECT old.display_id, old.revision_id, old.instance_id, old.input_key, calendar.position - 1, calendar.id, 'calendar.events.v1', '{}'
FROM pg_temp.set_bindings AS old
CROSS JOIN LATERAL unnest(old.calendar_ids) WITH ORDINALITY AS calendar(id, position);

-- The built-in connection retires with its resources; a retired one is all the kind may still name.
UPDATE haku_v1.resources SET retired_at = statement_timestamp()
  WHERE retired_at IS NULL AND integration_id IN (SELECT id FROM haku_v1.integrations WHERE kind = 'calendar-sets');
UPDATE haku_v1.integrations SET enabled = false, write_policy_id = NULL, status = 'disabled', retired_at = statement_timestamp(),
    secret_envelope = NULL, connection_generation = NULL, catalog_sequence = 0
  WHERE kind = 'calendar-sets' AND retired_at IS NULL;
DROP INDEX haku_v1.one_calendar_sets_integration;
ALTER TABLE haku_v1.integrations DROP CONSTRAINT calendar_sets_read_only;
ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_kind;
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_kind
  CHECK (kind IN ('home-assistant', 'external', 'http-json') OR (kind = 'calendar-sets' AND retired_at IS NOT NULL));
DROP TABLE haku_v1.calendar_set_sources;
DROP TABLE haku_v1.calendar_sets;

-- Calendar 2.3.0. Generated with node packages/sdk/builtins/seed-sql.ts --seed haku.calendar
INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', '2.3.0');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47', 'a8d93a87-324b-4969-8f6a-0852c35ac53b', '2.3.0', 'cf02650a55aa223e1395d8ca9735e66452ffa2f51d0677ab7e18b4afeaf46e5e', $widget$
{
  "formatVersion": 2,
  "key": "haku.calendar",
  "release": "2.3.0",
  "title": "Calendar",
  "inputs": {
    "calendar": {
      "capability": "calendar.events.v1",
      "multiple": {
        "max": 8,
        "mode": "combine"
      }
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
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = 'a8d93a87-324b-4969-8f6a-0852c35ac53b' WHERE id = '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47';
