-- Built-in Clock, Date and Text widgets (ADR-023). They read the display clock or their own settings and need no resource.
-- Their label names the instance in Studio, as the Light's does; only the Light renders it.

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', 'haku.clock');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '0b6ad2c4-8f0e-4e1b-9b2f-5d7e3c9a1a21', '1.0.0', 'c90891e916fa55a1726f316c354c31139bccc0544a1841e6374b92bb7ad4fb30', $widget$
{
  "formatVersion": 1,
  "key": "haku.clock",
  "release": "1.0.0",
  "title": "Clock",
  "footprints": [
    {
      "cols": 2,
      "rows": 2
    },
    {
      "cols": 4,
      "rows": 2
    },
    {
      "cols": 2,
      "rows": 1
    }
  ],
  "inputs": {},
  "settingDefaults": {
    "label": "Clock",
    "hourCycle": "h23"
  },
  "root": {
    "type": "stack",
    "children": [
      {
        "type": "time",
        "hourCycle": "hourCycle"
      },
      {
        "type": "date",
        "style": "long"
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = '0b6ad2c4-8f0e-4e1b-9b2f-5d7e3c9a1a21' WHERE id = '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', 'haku.date');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', '7a1c3e59-2b6d-4f8a-9c0e-1d3f5b7a9c41', '1.0.0', '9032ec2bdb12f1d9c6fa764b220fe8e89b50b0b54e72acad78e7065d56ed8f15', $widget$
{
  "formatVersion": 1,
  "key": "haku.date",
  "release": "1.0.0",
  "title": "Date",
  "footprints": [
    {
      "cols": 2,
      "rows": 2
    },
    {
      "cols": 2,
      "rows": 1
    }
  ],
  "inputs": {},
  "settingDefaults": {
    "label": "Date"
  },
  "root": {
    "type": "stack",
    "children": [
      {
        "type": "date",
        "style": "short"
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = '7a1c3e59-2b6d-4f8a-9c0e-1d3f5b7a9c41' WHERE id = '5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31';

INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('9d2e4b61-3a5c-4e7f-8b1d-2c4e6a8b0d51', 'haku.text');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('9d2e4b61-3a5c-4e7f-8b1d-2c4e6a8b0d51', 'b4f6a8c2-5d7e-4f9a-8c1b-3e5d7f9a1b61', '1.0.0', '74e892f8e14adeb7da1a30acfe8f050160599ddf1e88a81e9304a8834f954fab', $widget$
{
  "formatVersion": 1,
  "key": "haku.text",
  "release": "1.0.0",
  "title": "Text",
  "footprints": [
    {
      "cols": 2,
      "rows": 2
    },
    {
      "cols": 2,
      "rows": 1
    },
    {
      "cols": 4,
      "rows": 2
    }
  ],
  "inputs": {},
  "settingDefaults": {
    "label": "Text",
    "title": "Note",
    "body": "A short message for everyone who uses this display."
  },
  "root": {
    "type": "stack",
    "children": [
      {
        "type": "text",
        "setting": "title",
        "variant": "title"
      },
      {
        "type": "text",
        "setting": "body",
        "variant": "body"
      }
    ]
  }
}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = 'b4f6a8c2-5d7e-4f9a-8c1b-3e5d7f9a1b61' WHERE id = '9d2e4b61-3a5c-4e7f-8b1d-2c4e6a8b0d51';

-- Like the Light, built-in widgets stay active.
ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_light_is_active;
ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));
