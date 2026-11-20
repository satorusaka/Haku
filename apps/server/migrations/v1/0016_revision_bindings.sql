CREATE TABLE haku_v1.display_revision_widgets (
  display_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  definition_id uuid NOT NULL,
  version_id uuid NOT NULL,
  PRIMARY KEY (display_id, revision_id, instance_id),
  FOREIGN KEY (display_id, revision_id) REFERENCES haku_v1.display_revisions (display_id, id),
  FOREIGN KEY (definition_id, version_id) REFERENCES haku_v1.widget_versions (definition_id, id)
);

CREATE INDEX revision_widgets_by_definition ON haku_v1.display_revision_widgets (definition_id, display_id, revision_id);

CREATE TABLE haku_v1.display_revision_bindings (
  display_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  instance_id uuid NOT NULL,
  input_key text NOT NULL CHECK (input_key ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$'),
  resource_id uuid NOT NULL REFERENCES haku_v1.resources (id),
  PRIMARY KEY (display_id, revision_id, instance_id, input_key),
  FOREIGN KEY (display_id, revision_id, instance_id)
    REFERENCES haku_v1.display_revision_widgets (display_id, revision_id, instance_id)
);

CREATE INDEX revision_bindings_by_resource ON haku_v1.display_revision_bindings (resource_id, display_id, revision_id);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT ON haku_v1.display_revision_widgets, haku_v1.display_revision_bindings TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (retired) ON haku_v1.widget_definitions TO %I', serving_role);
END
$grant$;
