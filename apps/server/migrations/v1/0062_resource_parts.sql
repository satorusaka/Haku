-- The device a resource is a part of, by the device's key from the same integration (ADR-036): a climate unit's fan
-- mode, a media player's volume. NULL for a resource that is a device of its own.
ALTER TABLE haku_v1.resources
  ADD COLUMN part_of text CHECK (octet_length(part_of) BETWEEN 1 AND 128 AND part_of <> external_key);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT INSERT (part_of), UPDATE (part_of) ON haku_v1.resources TO %I', serving_role);
END
$grant$;
