-- A release's runtime module (ADR-041, HAK-204): the script Haku runs in its sandbox, kept with the release it came in,
-- so the module a connection runs always matches the manifest the Owner approved.
ALTER TABLE haku_v1.extension_releases
  ADD COLUMN runtime_module text CHECK (runtime_module IS NULL OR octet_length(runtime_module) BETWEEN 1 AND 1048576);
