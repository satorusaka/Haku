-- HAK-521: extensions that come with Haku. The server stores the ones in its own image at every start, each build under
-- its version and content digest, so they have no GitHub repository id or commit.
ALTER TABLE haku_v1.extensions
  ADD COLUMN bundled boolean NOT NULL DEFAULT false,
  ALTER COLUMN github_id DROP NOT NULL,
  ADD CONSTRAINT extension_source CHECK (bundled = (github_id IS NULL)),
  ADD CONSTRAINT extension_bundled_key CHECK (bundled = (package_key ~ '^haku[.-]'));
ALTER TABLE haku_v1.extension_releases ALTER COLUMN commit_sha DROP NOT NULL;

-- When a connection was added: Automatic weather and media stay with the first one, whatever is added later.
ALTER TABLE haku_v1.integrations ADD COLUMN created_at timestamptz NOT NULL DEFAULT statement_timestamp();
