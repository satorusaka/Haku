-- HAK-722: an extension may have 24 capabilities, as the release check already allows.
ALTER TABLE haku_v1.extension_releases
  DROP CONSTRAINT extension_releases_capabilities_check,
  ADD CONSTRAINT extension_releases_capabilities_check CHECK (jsonb_typeof(capabilities) = 'array' AND jsonb_array_length(capabilities) <= 24);
