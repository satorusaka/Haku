-- The icons an extension release adds (doc 34, HAK-335): its checked icons.json, by each icon's own name. Path data
-- only, never SVG markup. Kept with the release, so a rollback draws the icons it had.
ALTER TABLE haku_v1.extension_releases
  ADD COLUMN icons jsonb CHECK (icons IS NULL OR (jsonb_typeof(icons) = 'object' AND octet_length(icons::text) <= 2097152));
