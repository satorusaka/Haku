-- Device certificates the Owner trusted for a connection that runs extension code (ADR-041, HAK-207): SHA-256
-- fingerprints by origin, such as {"https://192.168.1.20:5001": "AB:CD:…"}, for local devices with self-signed
-- certificates. Only devices at the address the Owner typed are reached at all; this lets their TLS handshake pass.
ALTER TABLE haku_v1.integrations ADD COLUMN runtime_certificates jsonb
  CHECK (jsonb_typeof(runtime_certificates) = 'object' AND octet_length(runtime_certificates::text) <= 4096);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT UPDATE (runtime_certificates) ON haku_v1.integrations TO %I', serving_role);
END
$grant$;
