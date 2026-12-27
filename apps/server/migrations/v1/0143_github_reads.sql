-- What Haku last read from GitHub about extensions, so Studio doesn't wait for GitHub and a restart forgets nothing.
-- Everything here can be read again: deleting a row only costs time.
CREATE TABLE haku_v1.github_reads (
  key text PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 500),
  value json NOT NULL,
  read_at timestamptz NOT NULL
);

DO $grant$
BEGIN
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON haku_v1.github_reads TO %I', current_setting('haku_v1.serving_role')::name);
END
$grant$;
