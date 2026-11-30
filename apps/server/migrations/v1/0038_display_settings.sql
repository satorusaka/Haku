-- ADR-030: display settings live on the server, one versioned row per display. A display without a row has the
-- defaults at version 0. The settings PIN (ADR-029) is a PBKDF2-SHA-256 verifier the display may cache offline.
CREATE TABLE haku_v1.display_settings (
  display_id uuid PRIMARY KEY REFERENCES haku_v1.displays (id),
  version integer NOT NULL CHECK (version > 0),
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object' AND octet_length(settings::text) <= 16384),
  pin_salt bytea CHECK (octet_length(pin_salt) = 16),
  pin_hash bytea CHECK (octet_length(pin_hash) = 32),
  pin_iterations integer CHECK (pin_iterations BETWEEN 10000 AND 1000000),
  CHECK ((pin_salt IS NULL) = (pin_hash IS NULL) AND (pin_hash IS NULL) = (pin_iterations IS NULL))
);

-- The viewport a paired display last reported, for Studio's "Use this display's screen" (ADR-028).
ALTER TABLE haku_v1.displays
  ADD COLUMN reported_width integer CHECK (reported_width BETWEEN 100 AND 8192),
  ADD COLUMN reported_height integer CHECK (reported_height BETWEEN 100 AND 8192),
  ADD COLUMN viewport_reported_at timestamptz,
  ADD CONSTRAINT reported_viewport_complete CHECK (
    (reported_width IS NULL) = (reported_height IS NULL) AND (reported_width IS NULL) = (viewport_reported_at IS NULL)
  );

-- The household location for sunrise and sunset (ADR-027), set by the Owner.
CREATE TABLE haku_v1.household_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  location_label text CHECK (char_length(location_label) BETWEEN 1 AND 120),
  latitude double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude BETWEEN -180 AND 180),
  time_zone text CHECK (char_length(time_zone) BETWEEN 1 AND 64),
  CHECK ((location_label IS NULL) = (latitude IS NULL) AND (latitude IS NULL) = (longitude IS NULL)
    AND (longitude IS NULL) = (time_zone IS NULL))
);
INSERT INTO haku_v1.household_settings DEFAULT VALUES;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE (version, settings, pin_salt, pin_hash, pin_iterations) ON haku_v1.display_settings TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (reported_width, reported_height, viewport_reported_at) ON haku_v1.displays TO %I', serving_role);
  EXECUTE format('GRANT SELECT, UPDATE (version, location_label, latitude, longitude, time_zone) ON haku_v1.household_settings TO %I', serving_role);
END
$grant$;
