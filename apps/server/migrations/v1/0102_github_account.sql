-- An optional GitHub account the Owner connects in Studio (HAK-375). Its token, sealed with the server's key, goes only
-- with GitHub API reads, raising them from 60 an hour for the network to the account's own limit. The login is shown
-- in Studio. `github_token_rejected_at` marks a token GitHub refused, so Studio can ask to reconnect.
ALTER TABLE haku_v1.household_settings
  ADD COLUMN github_token text CHECK (char_length(github_token) <= 21900),
  ADD COLUMN github_login text CHECK (char_length(github_login) BETWEEN 1 AND 39),
  ADD COLUMN github_connected_at timestamptz,
  ADD COLUMN github_token_rejected_at timestamptz,
  ADD CONSTRAINT household_settings_github_account CHECK ((github_token IS NULL) = (github_login IS NULL) AND (github_token IS NULL) = (github_connected_at IS NULL));

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (github_token, github_login, github_connected_at, github_token_rejected_at) ON haku_v1.household_settings TO %I', serving_role);
END
$grant$;
