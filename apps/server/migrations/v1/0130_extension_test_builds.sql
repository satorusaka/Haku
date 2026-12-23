-- HAK-600: an unpublished extension can be installed from a file while Developer mode is on. Such a test build is
-- stored under its version and digest, like a bundled one, so it can change without a new version number. Nothing it
-- brings is final until a published release brings it too.
ALTER TABLE haku_v1.household_settings ADD COLUMN extension_developer_mode boolean NOT NULL DEFAULT false;

-- A test build may come before the extension's first release, so its GitHub repository id isn't known yet.
ALTER TABLE haku_v1.extensions DROP CONSTRAINT extension_source,
  ADD CONSTRAINT extension_source CHECK (NOT bundled OR github_id IS NULL);

ALTER TABLE haku_v1.extension_releases
  ADD COLUMN test_file text CHECK (char_length(test_file) BETWEEN 1 AND 120),
  ADD COLUMN uploaded_at timestamptz,
  ADD CONSTRAINT extension_test_build CHECK ((test_file IS NULL) = (uploaded_at IS NULL));

-- Several test builds, and then the published release, may give a widget the same version number.
ALTER TABLE haku_v1.widget_versions ADD COLUMN test boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT widget_versions_definition_id_release_key;
CREATE UNIQUE INDEX widget_versions_release ON haku_v1.widget_versions (definition_id, release) WHERE NOT test;

ALTER TABLE haku_v1.extension_capabilities ADD COLUMN test boolean NOT NULL DEFAULT false;

-- What the Owner had allowed each connection before the first test build, for when a published version returns.
CREATE TABLE haku_v1.extension_published_grants (
  integration_id uuid PRIMARY KEY REFERENCES haku_v1.integrations (id) ON DELETE CASCADE,
  publisher text NOT NULL,
  runtime jsonb NOT NULL,
  approved_version text NOT NULL,
  approved_at timestamptz NOT NULL
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (extension_developer_mode) ON haku_v1.household_settings TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (repository, github_id, curated) ON haku_v1.extensions TO %I', serving_role);
  EXECUTE format('GRANT DELETE ON haku_v1.extension_releases, haku_v1.extension_release_widgets, haku_v1.extension_capabilities TO %I', serving_role);
  EXECUTE format('GRANT INSERT (test), UPDATE (test) ON haku_v1.widget_versions TO %I', serving_role);
  EXECUTE format('GRANT UPDATE (test) ON haku_v1.extension_capabilities TO %I', serving_role);
  EXECUTE format('GRANT SELECT, INSERT, DELETE ON haku_v1.extension_published_grants TO %I', serving_role);
END
$grant$;
