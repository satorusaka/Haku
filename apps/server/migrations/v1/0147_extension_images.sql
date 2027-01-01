-- Pictures an extension release ships for its own widgets (doc 34, HAK-840). Haku keeps its own WebP of each, at most
-- 1024 pixels a side, never the publisher's file, and serves smaller ones from it. Named by the digest of that WebP, so
-- a display's address for one never changes. They go with their release.
CREATE TABLE haku_v1.extension_release_images (
  extension_id uuid NOT NULL,
  release_version text NOT NULL,
  name text NOT NULL CHECK (name ~ '^[a-z0-9][a-z0-9_]{0,47}$'),
  dark boolean NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 1024),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 1024),
  webp bytea NOT NULL CHECK (octet_length(webp) <= 2097152),
  PRIMARY KEY (extension_id, release_version, name, dark),
  FOREIGN KEY (extension_id, release_version) REFERENCES haku_v1.extension_releases (extension_id, version) ON DELETE CASCADE
);
CREATE INDEX extension_release_image_digest ON haku_v1.extension_release_images (digest);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON haku_v1.extension_release_images TO %I', serving_role);
END
$grant$;
