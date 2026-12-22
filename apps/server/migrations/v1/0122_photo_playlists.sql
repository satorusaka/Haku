-- HAK-543: photos from a connection, for Photos backgrounds. A playlist is the photos one selection holds now; equal
-- selections on one connection share it. Only references to images live here: the pictures are in a cache on disk.
CREATE TABLE haku_v1.photo_playlists (
  id uuid PRIMARY KEY,
  integration_id uuid NOT NULL REFERENCES haku_v1.integrations (id) ON DELETE CASCADE,
  -- The selection's picks, without labels, and their digest.
  digest text NOT NULL,
  picks jsonb NOT NULL,
  -- Collections are checked every hour; chosen photos are listed once.
  live boolean NOT NULL,
  -- Changes when the listed photos do, so displays know to read them again.
  version integer NOT NULL DEFAULT 0,
  fingerprint text,
  -- The connection settings and extension release the image references came from.
  resolved_from text,
  problem text,
  next_check_at timestamptz NOT NULL DEFAULT '-infinity',
  UNIQUE (integration_id, digest)
);

CREATE TABLE haku_v1.photos (
  id uuid PRIMARY KEY,
  integration_id uuid NOT NULL REFERENCES haku_v1.integrations (id) ON DELETE CASCADE,
  width integer NOT NULL CHECK (width > 0),
  height integer NOT NULL CHECK (height > 0),
  image jsonb NOT NULL
);
CREATE INDEX photos_by_integration ON haku_v1.photos (integration_id);

CREATE TABLE haku_v1.photo_playlist_photos (
  playlist_id uuid NOT NULL REFERENCES haku_v1.photo_playlists (id) ON DELETE CASCADE,
  photo_id uuid NOT NULL REFERENCES haku_v1.photos (id),
  details jsonb NOT NULL,
  PRIMARY KEY (playlist_id, photo_id)
);
CREATE INDEX photo_playlist_photos_by_photo ON haku_v1.photo_playlist_photos (photo_id);

-- The playlists behind what a display shows now: its own background (no page) and its published pages'.
CREATE TABLE haku_v1.display_photo_playlists (
  display_id uuid NOT NULL REFERENCES haku_v1.displays (id) ON DELETE CASCADE,
  page_id uuid,
  playlist_id uuid NOT NULL REFERENCES haku_v1.photo_playlists (id) ON DELETE CASCADE,
  UNIQUE NULLS NOT DISTINCT (display_id, page_id)
);
CREATE INDEX display_photo_playlists_by_playlist ON haku_v1.display_photo_playlists (playlist_id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON haku_v1.photo_playlists, haku_v1.photos,
    haku_v1.photo_playlist_photos, haku_v1.display_photo_playlists TO %I', serving_role);
END
$grant$;
