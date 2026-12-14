-- The one-time third-party code notice (ADR-041, HAK-203, HAK-207): when the Owner first agreed to install an extension
-- that runs code on this server. Studio shows the notice until then.
ALTER TABLE haku_v1.household_settings ADD COLUMN extension_code_notice_at timestamptz;

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (extension_code_notice_at) ON haku_v1.household_settings TO %I', serving_role);
END
$grant$;
