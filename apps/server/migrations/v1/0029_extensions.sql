CREATE TABLE haku_v1.extension_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository text NOT NULL UNIQUE,
  github_id text NOT NULL UNIQUE
);

CREATE TABLE haku_v1.extensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_key text NOT NULL UNIQUE,
  repository text NOT NULL,
  github_id text NOT NULL,
  curated boolean NOT NULL,
  active_version text,
  previous_version text,
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CHECK (active_version IS DISTINCT FROM previous_version OR active_version IS NULL)
);

CREATE TABLE haku_v1.extension_releases (
  extension_id uuid NOT NULL REFERENCES haku_v1.extensions (id),
  version text NOT NULL,
  commit_sha text NOT NULL CHECK (commit_sha ~ '^[a-f0-9]{40}$'),
  manifest_digest text NOT NULL CHECK (manifest_digest ~ '^[a-f0-9]{64}$'),
  manifest jsonb NOT NULL,
  connector jsonb,
  PRIMARY KEY (extension_id, version)
);

ALTER TABLE haku_v1.extensions
  ADD FOREIGN KEY (id, active_version) REFERENCES haku_v1.extension_releases (extension_id, version),
  ADD FOREIGN KEY (id, previous_version) REFERENCES haku_v1.extension_releases (extension_id, version);

CREATE TABLE haku_v1.extension_release_widgets (
  extension_id uuid NOT NULL,
  release_version text NOT NULL,
  definition_id uuid NOT NULL REFERENCES haku_v1.widget_definitions (id),
  widget_version_id uuid NOT NULL,
  PRIMARY KEY (extension_id, release_version, definition_id),
  FOREIGN KEY (extension_id, release_version) REFERENCES haku_v1.extension_releases (extension_id, version)
);

ALTER TABLE haku_v1.widget_definitions ADD COLUMN extension_id uuid REFERENCES haku_v1.extensions (id);
CREATE INDEX widget_definition_extension ON haku_v1.widget_definitions (extension_id) WHERE extension_id IS NOT NULL;

ALTER TABLE haku_v1.integrations DROP CONSTRAINT integrations_kind_check,
  ADD COLUMN extension_id uuid REFERENCES haku_v1.extensions (id),
  ADD COLUMN allow_private_endpoint boolean NOT NULL DEFAULT false,
  ADD CHECK (kind IN ('home-assistant', 'external', 'http-json')),
  ADD CHECK ((kind = 'http-json') = (extension_id IS NOT NULL)),
  ADD CHECK (kind = 'http-json' OR NOT allow_private_endpoint),
  ADD CHECK (kind <> 'http-json' OR (write_policy_id IS NULL AND provider_instance_id IS NOT NULL));
CREATE INDEX integration_extension ON haku_v1.integrations (extension_id) WHERE extension_id IS NOT NULL;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.extension_sources TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT ON haku_v1.extensions, haku_v1.extension_releases, haku_v1.extension_release_widgets TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (active_version, previous_version, updated_at) ON haku_v1.extensions TO %I', serving_role);
  EXECUTE format('GRANT INSERT (extension_id) ON haku_v1.widget_definitions TO %I', serving_role);
  EXECUTE format('GRANT INSERT (extension_id, allow_private_endpoint), UPDATE (allow_private_endpoint) ON haku_v1.integrations TO %I', serving_role);
END
$grant$;
