-- Only applied in a new, socket-only development cluster by its own migration role.
CREATE SCHEMA demo;
CREATE TABLE demo.packages (
  key text NOT NULL, release text NOT NULL, digest text NOT NULL UNIQUE, manifest jsonb NOT NULL,
  PRIMARY KEY (key, release)
);
CREATE TABLE demo.revisions (
  id uuid PRIMARY KEY, digest text NOT NULL REFERENCES demo.packages(digest),
  registry_digest text NOT NULL, instance jsonb NOT NULL
);
CREATE TABLE demo.active (
  singleton boolean PRIMARY KEY CHECK (singleton),
  revision uuid NOT NULL REFERENCES demo.revisions(id)
);
-- Doc 29 (HAK-262): the published screen saver, one Full Page revision shown on the Display's cover layer when idle.
CREATE TABLE demo.screen_saver (
  singleton boolean PRIMARY KEY CHECK (singleton),
  revision uuid NOT NULL REFERENCES demo.revisions(id)
);
-- HAK-263: the Full Page widget each event kind opens as a cover.
CREATE TABLE demo.covers (
  event text PRIMARY KEY,
  revision uuid NOT NULL REFERENCES demo.revisions(id)
);
CREATE TABLE demo.reports (id text PRIMARY KEY, report jsonb NOT NULL);
GRANT USAGE ON SCHEMA demo TO haku_app;
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA demo TO haku_app;
GRANT UPDATE ON demo.active, demo.screen_saver, demo.covers, demo.reports TO haku_app;
GRANT DELETE ON demo.screen_saver TO haku_app;
