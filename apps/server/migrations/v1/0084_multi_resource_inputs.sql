-- Multi-resource inputs: a widget input with `multiple` binds several resources in order, and the server combines their
-- reports. Each published binding row carries its place in the input's list; a single-resource input is position 0.
ALTER TABLE haku_v1.display_revision_bindings
  ADD COLUMN position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 7);
-- Commands act on one resource, so they always name position 0; the column only completes the key they reference.
ALTER TABLE haku_v1.runtime_commands
  ADD COLUMN position smallint NOT NULL DEFAULT 0 CHECK (position = 0);

DO $keys$
DECLARE
  command_fk name;
  binding_pk name;
BEGIN
  SELECT conname INTO STRICT command_fk FROM pg_constraint
    WHERE contype = 'f'
      AND conrelid = 'haku_v1.runtime_commands'::regclass
      AND confrelid = 'haku_v1.display_revision_bindings'::regclass;
  EXECUTE format('ALTER TABLE haku_v1.runtime_commands DROP CONSTRAINT %I', command_fk);
  SELECT conname INTO STRICT binding_pk FROM pg_constraint
    WHERE contype = 'p' AND conrelid = 'haku_v1.display_revision_bindings'::regclass;
  EXECUTE format('ALTER TABLE haku_v1.display_revision_bindings DROP CONSTRAINT %I', binding_pk);
END
$keys$;

ALTER TABLE haku_v1.display_revision_bindings
  ADD CONSTRAINT display_revision_bindings_pkey PRIMARY KEY (display_id, revision_id, instance_id, input_key, position);
ALTER TABLE haku_v1.runtime_commands ADD CONSTRAINT runtime_commands_binding_fk
  FOREIGN KEY (display_id, revision_id, instance_id, input_key, position)
    REFERENCES haku_v1.display_revision_bindings (display_id, revision_id, instance_id, input_key, position);
