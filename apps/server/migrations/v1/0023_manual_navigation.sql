ALTER TABLE haku_v1.context_rule_versions ALTER COLUMN target_page_id TYPE text USING target_page_id::text;
ALTER TABLE haku_v1.context_rule_versions ADD CHECK (char_length(target_page_id) BETWEEN 1 AND 128);
ALTER TABLE haku_v1.context_navigation_intents ALTER COLUMN page_id TYPE text USING page_id::text;
ALTER TABLE haku_v1.context_navigation_intents ADD CHECK (char_length(page_id) BETWEEN 1 AND 128);

CREATE TABLE haku_v1.context_manual_navigation (
  display_id uuid PRIMARY KEY,
  pairing_id uuid NOT NULL,
  revision_id uuid NOT NULL,
  page_id text NOT NULL CHECK (char_length(page_id) BETWEEN 1 AND 128),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (pairing_id, display_id) REFERENCES haku_v1.display_pairings (id, display_id),
  FOREIGN KEY (display_id, revision_id) REFERENCES haku_v1.display_revisions (display_id, id)
);

DO $grant$
DECLARE
  serving_role name := current_setting('haku_v1.serving_role')::name;
BEGIN
  EXECUTE format('GRANT SELECT, DELETE, INSERT (display_id, pairing_id, revision_id, page_id),
    UPDATE (pairing_id, revision_id, page_id, recorded_at) ON haku_v1.context_manual_navigation TO %I', serving_role);
END
$grant$;
