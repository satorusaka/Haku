CREATE TABLE haku_v1.resource_shares (
  space_id uuid NOT NULL REFERENCES haku_v1.spaces (id),
  resource_id uuid NOT NULL REFERENCES haku_v1.resources (id),
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  PRIMARY KEY (space_id, resource_id)
);

CREATE INDEX catalog_resources_by_integration ON haku_v1.resources (integration_id, id);
CREATE INDEX resource_shares_by_resource ON haku_v1.resource_shares (resource_id, space_id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT (space_id, resource_id), DELETE ON haku_v1.resource_shares TO %I', serving_role);
END
$grant$;
