-- HAK-548: the playlists behind a display's Photos widgets too. A widget's row has no page: its id is enough, since a
-- widget sits on one page.
ALTER TABLE haku_v1.display_photo_playlists
  ADD COLUMN widget_id uuid,
  ADD CHECK (widget_id IS NULL OR page_id IS NULL),
  DROP CONSTRAINT display_photo_playlists_display_id_page_id_key,
  ADD UNIQUE NULLS NOT DISTINCT (display_id, page_id, widget_id);
