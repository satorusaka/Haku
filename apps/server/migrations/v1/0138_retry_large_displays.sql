-- The most a display may hold went from 2 to 8 MiB (HAK-709). Displays held on an older widget only for their size are
-- tried again when the server starts.
DELETE FROM haku_v1.display_widget_holds WHERE issues @> '[{"code": "PUBLICATION_TOO_LARGE"}]';
