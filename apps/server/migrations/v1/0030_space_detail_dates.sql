ALTER TABLE haku_v1.space_memberships ADD COLUMN joined_at timestamptz;
ALTER TABLE haku_v1.space_memberships ALTER COLUMN joined_at SET DEFAULT statement_timestamp();

ALTER TABLE haku_v1.resource_shares ADD COLUMN shared_at timestamptz;
ALTER TABLE haku_v1.resource_shares ALTER COLUMN shared_at SET DEFAULT statement_timestamp();
