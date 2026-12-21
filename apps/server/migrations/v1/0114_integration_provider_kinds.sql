-- HAK-508 (Provider-neutral integrations): a connection's kind names its provider. 'external' covered two different
-- things; it becomes 'extension' (a sandboxed runtime module, ADR-041) or 'adapter' (an external WebSocket adapter,
-- to be retired in HAK-522). Breaking change: Haku is in early development.
ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_kind;
ALTER TABLE haku_v1.integrations DROP CONSTRAINT integration_extension_link;
UPDATE haku_v1.integrations SET kind = CASE WHEN endpoint LIKE 'haku-runtime://%' THEN 'extension' ELSE 'adapter' END
  WHERE kind = 'external';
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_kind
  CHECK (kind IN ('home-assistant', 'extension', 'adapter') OR (kind IN ('calendar-sets', 'http-json') AND retired_at IS NOT NULL));
-- An extension connection runs a module: its address is always haku-runtime://<module>. Others never are.
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_runtime_address
  CHECK ((kind = 'extension') = (endpoint LIKE 'haku-runtime://%') OR retired_at IS NOT NULL);
ALTER TABLE haku_v1.integrations ADD CONSTRAINT integration_extension_link
  CHECK (CASE kind WHEN 'http-json' THEN extension_id IS NOT NULL WHEN 'home-assistant' THEN extension_id IS NULL ELSE true END);
