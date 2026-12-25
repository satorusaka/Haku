-- HAK-659: a release may change a capability's schema, as the extension's widgets and code switch with it. A name
-- still keeps its owner, but no longer one schema for good.
ALTER TABLE haku_v1.extension_capabilities DROP COLUMN schema_digest;
