-- HAK-763: an extension comes from the official catalog, the community catalog or the Owner's own repository.
ALTER TABLE haku_v1.extensions ADD COLUMN origin text CHECK (origin IN ('official', 'community', 'own'));
UPDATE haku_v1.extensions SET origin = CASE WHEN curated THEN 'official' ELSE 'own' END;
ALTER TABLE haku_v1.extensions ALTER COLUMN origin SET NOT NULL, DROP COLUMN curated;

-- 'offered' until the Owner turns the community catalog on or hides the offer; 'off' after hiding it or turning it off.
ALTER TABLE haku_v1.household_settings
  ADD COLUMN community_extensions text NOT NULL DEFAULT 'offered' CHECK (community_extensions IN ('offered', 'on', 'off'));

DO $grant$
BEGIN
  EXECUTE format('GRANT UPDATE (origin) ON haku_v1.extensions TO %I', current_setting('haku_v1.serving_role')::name);
  EXECUTE format('GRANT UPDATE (community_extensions) ON haku_v1.household_settings TO %I', current_setting('haku_v1.serving_role')::name);
END
$grant$;
