-- HAK-519: the manifest key `adapter` is now `connection`. Installed releases keep working: their stored manifests take
-- the new name, and connections keep their settings. The digest stays that of the file as it was published.
UPDATE haku_v1.extension_releases
  SET manifest = (manifest - 'adapter') || jsonb_build_object('connection', manifest -> 'adapter')
  WHERE manifest ? 'adapter';
