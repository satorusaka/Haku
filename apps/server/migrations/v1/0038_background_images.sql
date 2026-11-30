-- HAK-126: uploaded background images (ADR-005). The server keeps only WebP renditions with metadata removed,
-- never the original upload. Image bytes live in PostgreSQL so backup and restore cover them, with a household cap
-- enforced by the server (1 GiB of renditions).
CREATE TABLE haku_v1.background_images (
  id uuid PRIMARY KEY,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 16384),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 16384),
  bytes bigint NOT NULL CHECK (bytes > 0),
  uploaded_by uuid REFERENCES haku_v1.accounts (id),
  uploaded_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX background_images_by_upload ON haku_v1.background_images (uploaded_at DESC, id);

CREATE TABLE haku_v1.background_image_renditions (
  image_id uuid NOT NULL REFERENCES haku_v1.background_images (id) ON DELETE CASCADE,
  width integer NOT NULL CHECK (width IN (640, 1280, 1920, 2560)),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 16384),
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 16777216),
  PRIMARY KEY (image_id, width)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT (id, label, width, height, bytes, uploaded_by) ON haku_v1.background_images TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT (image_id, width, height, data) ON haku_v1.background_image_renditions TO %I', serving_role);
END
$grant$;
