-- HAK-511: what the Owner approved for each connection that runs extension code. The permissions are the union of
-- every release's runtime the Owner allowed for it, so a rollback to code they approved before needs no new consent,
-- while an automatic update or a rollback that needs more stops. The publisher is the repository the code came from.
CREATE TABLE haku_v1.integration_grants (
  integration_id uuid PRIMARY KEY REFERENCES haku_v1.integrations (id) ON DELETE CASCADE,
  publisher text NOT NULL CHECK (char_length(publisher) BETWEEN 1 AND 200),
  runtime jsonb NOT NULL CHECK (jsonb_typeof(runtime) = 'object' AND octet_length(runtime::text) <= 65536),
  approved_version text NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- Connections that run code today were approved with the release they run.
INSERT INTO haku_v1.integration_grants (integration_id, publisher, runtime, approved_version)
SELECT integration.id, extension.repository, release.manifest -> 'runtime', release.version
FROM haku_v1.integrations integration
JOIN haku_v1.extensions extension ON extension.id = integration.extension_id
JOIN haku_v1.extension_releases release ON release.extension_id = extension.id AND release.version = extension.active_version
WHERE integration.kind = 'extension' AND integration.retired_at IS NULL AND release.manifest ? 'runtime';

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE ON haku_v1.integration_grants TO %I', serving_role);
END
$grant$;
