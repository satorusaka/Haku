-- GitHub gives out tokens that last eight hours, with a refresh token to renew them (HAK-826). The refresh token is
-- sealed like the token itself. Both are empty for a token that doesn't run out.
ALTER TABLE haku_v1.household_settings
  ADD COLUMN github_refresh_token text CHECK (char_length(github_refresh_token) <= 21900),
  ADD COLUMN github_token_expires_at timestamptz,
  ADD CONSTRAINT household_settings_github_renewal CHECK (github_token IS NOT NULL OR (github_refresh_token IS NULL AND github_token_expires_at IS NULL));

DO $grant$
BEGIN
  EXECUTE format('GRANT UPDATE (github_refresh_token, github_token_expires_at) ON haku_v1.household_settings TO %I', current_setting('haku_v1.serving_role')::name);
END
$grant$;
