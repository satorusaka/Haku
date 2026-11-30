-- The display-wide background becomes a display setting, so it changes live like the theme and key colour. Page
-- backgrounds stay in the layout and still apply on publish. Each display takes its draft's background, or its active
-- revision's when the draft has none, and drafts drop the old field. Published revisions keep it; it's ignored.
-- Fill screen is retired: calibration fits the grid to the screen, so stored settings drop it.

WITH moved AS (
  SELECT display.id AS display_id,
    COALESCE(NULLIF(draft.document->'background', 'null'::jsonb), NULLIF(revision.document->'background', 'null'::jsonb)) AS background
  FROM haku_v1.displays AS display
  JOIN haku_v1.display_drafts AS draft ON draft.display_id = display.id
  LEFT JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
)
INSERT INTO haku_v1.display_settings (display_id, version, settings)
SELECT display_id, 1, jsonb_build_object('background', background) FROM moved WHERE background IS NOT NULL
ON CONFLICT (display_id) DO UPDATE
  SET version = display_settings.version + 1, settings = display_settings.settings || EXCLUDED.settings;

UPDATE haku_v1.display_settings SET settings = settings - 'fill', version = version + 1 WHERE settings ? 'fill';

UPDATE haku_v1.display_drafts SET document = document - 'background' WHERE document ? 'background';
