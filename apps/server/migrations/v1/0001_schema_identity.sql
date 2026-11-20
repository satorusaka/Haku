CREATE TABLE haku_v1.schema_identity (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  generation integer NOT NULL CHECK (generation = 1)
);

INSERT INTO haku_v1.schema_identity (generation) VALUES (1);
