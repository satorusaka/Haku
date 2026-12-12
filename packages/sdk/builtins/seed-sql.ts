// Printed apps/server/migrations/v1/0035_widget_format_v2.sql from the SDK built-ins. Later built-in changes are seeded by new
// migrations (0039 for Clock 2.1.0); this generator is kept for reference:
//   node packages/sdk/builtins/seed-sql.ts > apps/server/migrations/v1/0035_widget_format_v2.sql
// With --declared-settings it prints migration 0056 (every built-in re-seeded with declared settings) instead; the version ids
// are random, so print it once:
//   node packages/sdk/builtins/seed-sql.ts --declared-settings > apps/server/migrations/v1/0056_declared_settings.sql
import { randomUUID } from 'node:crypto'
import { widgetPackageDigest } from '../../../apps/server/src/v1/modules/widgets/catalog.ts'
import builtins from './index.ts'

const ids: Record<string, [definition: string, version: string]> = {
  'haku.light': ['70279dd1-697d-4d90-a96c-ae7ed2921e64', '8c3f5a17-2e9b-4d6a-b1c4-7f0e2d9a5b81'],
  'haku.clock': ['3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11', '1e7b9d23-6f4a-4c8e-9a2d-5b3c7e1f0a92'],
  'haku.date': ['5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31', '4a2c6e81-9b3d-4f7a-8e1c-2d5f9b7a3c03'],
  'haku.text': ['9d2e4b61-3a5c-4e7f-8b1d-2c4e6a8b0d51', '6f8a1c34-7d2e-4b9f-a5c3-8e0d4b6f2a14'],
}

const definitionIds: Record<string, string> = {
  'haku.light': '70279dd1-697d-4d90-a96c-ae7ed2921e64',
  'haku.clock': '3c5bd1f0-4c37-4bd3-9a5e-2a1f0d0c6b11',
  'haku.date': '5e8f2a77-1d4b-4c8e-8f3a-6b2c9d0e4f31',
  'haku.text': '9d2e4b61-3a5c-4e7f-8b1d-2c4e6a8b0d51',
  'haku.media': 'b7d4e2a9-3c61-4f5e-8a0d-6e2b9c4f1a73',
  'haku.calendar': '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47',
  'haku.climate': 'c4e8b2d6-1a3f-4e5b-9c7d-8f0a2b4c6e19',
  'haku.weather': 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31',
  'haku.switch': 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f601',
  'haku.icon-switch': 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f611',
  'haku.slider': 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f621',
  'haku.stepper': 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f631',
  'haku.button': 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f641',
  'haku.mode': 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f651',
  'haku.readout': 'c1a2b3c4-d5e6-4f70-8a91-b2c3d4e5f661',
  'haku.status': 'ed58c662-09df-46e2-8b07-b24659644a6c',
  'haku.blind': 'ebfd7706-261a-4654-9759-bf54b6f19097',
  'haku.cover': '013229ab-5c08-4049-b3cc-f1e99d8c0e1a',
  'haku.garage': '708a4f70-e180-47ed-8378-43a8252d16c4',
  'haku.lamp': '20dbae79-7f15-4894-af85-98a561206db0',
  'haku.warmth': '5d56a140-83ce-473f-aac4-ccc9d1d4c478',
  'haku.fan': '8f12c21a-fb74-4c00-babf-10937e9f308d',
  'haku.forecast': 'a63f2338-b30a-4549-8a1d-2e31bf33541b',
  'haku.hourly': 'f6cb564c-71a7-4d06-b410-ba72eb12d293',
  'haku.daily': 'f0c5db06-b110-420b-b593-dc15837f1cc4',
}

// With --seed haku.climate,haku.mode it prints the single-widget seeds (the 0055 form) for the named built-ins, under a header
// comment you add by hand. Pass --new with any keys being introduced. The version ids are random, so print once:
//   node packages/sdk/builtins/seed-sql.ts --seed haku.climate,haku.mode
const seedFlag = process.argv.indexOf('--seed')
if (seedFlag !== -1) {
  const keys = (process.argv[seedFlag + 1] ?? '').split(',').filter(Boolean)
  if (keys.length === 0) throw new Error('--seed takes a comma-separated list of widget keys.')
  const newFlag = process.argv.indexOf('--new')
  const newKeys = new Set(newFlag === -1 ? [] : (process.argv[newFlag + 1] ?? '').split(','))
  if ([...newKeys].some(key => !keys.includes(key))) throw new Error('--new takes widget keys from --seed.')
  const parts: string[] = []
  // A new definition can only be active after its version exists. The migration restores the check in the same transaction.
  if (newKeys.size) parts.push('ALTER TABLE haku_v1.widget_definitions DROP CONSTRAINT builtin_widgets_are_active;')
  for (const key of keys) {
    const pkg = Object.values(builtins).find((entry) => entry.package.key === key)?.package
    const definition = definitionIds[key]
    if (!pkg || !definition) throw new Error(`No built-in ${key}.`)
    const version = randomUUID()
    if (newKeys.has(key)) parts.push(`INSERT INTO haku_v1.widget_definitions (id, key) VALUES ('${definition}', '${key}');`)
    parts.push(`INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('${definition}', '${pkg.release}');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('${definition}', '${version}', '${pkg.release}', '${widgetPackageDigest(pkg)}', $widget$
${JSON.stringify(pkg, null, 2)}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = '${version}' WHERE id = '${definition}';`)
  }
  if (newKeys.size) parts.push(`ALTER TABLE haku_v1.widget_definitions ADD CONSTRAINT builtin_widgets_are_active
CHECK (key NOT LIKE 'haku.%' OR (NOT retired AND active_version_id IS NOT NULL));`)
  console.log(parts.join('\n'))
  process.exit(0)
}

if (process.argv.includes('--declared-settings')) {
  const parts = [`-- Widgets declare their settings (typed \`settings\`) instead of \`settingDefaults\`. Every built-in is re-seeded with a patch
-- release in the new form and published displays follow it. Nothing is deployed, so imported and extension widgets in the old
-- form are not converted: a database that holds any must be reset.
-- Generated by packages/sdk/builtins/seed-sql.ts --declared-settings; packages/sdk/test/builtins-migration.test.mjs checks it still matches.
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM haku_v1.widget_versions v JOIN haku_v1.widget_definitions d ON d.id = v.definition_id
    WHERE d.key NOT LIKE 'haku.%' AND v.artifact ? 'settingDefaults'
  ) THEN
    RAISE EXCEPTION 'This database holds imported or extension widgets with settingDefaults. Reset it before upgrading to declared settings.';
  END IF;
END
$guard$;
`]
  for (const { package: pkg } of Object.values(builtins)) {
    const definition = definitionIds[pkg.key]
    if (!definition) throw new Error(`No definition id for ${pkg.key}.`)
    const version = randomUUID()
    parts.push(`INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('${definition}', '${pkg.release}');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('${definition}', '${version}', '${pkg.release}', '${widgetPackageDigest(pkg)}', $widget$
${JSON.stringify(pkg, null, 2)}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = '${version}', previous_version_id = NULL WHERE id = '${definition}';
UPDATE haku_v1.display_revision_widgets SET version_id = '${version}' WHERE definition_id = '${definition}';
`)
  }
  parts.push(`DELETE FROM haku_v1.widget_versions WHERE artifact ? 'settingDefaults';`)
  console.log(parts.join('\n'))
  process.exit(0)
}

const parts = [`-- Widget package format version 2 replaces version 1 (ADR-031, HAK-118). Built-in widgets move to version 2 and
-- published displays follow them. Nothing is deployed, so extension and imported version 1 packages are not
-- converted: a database that holds any must be reset.
-- Generated by packages/sdk/builtins/seed-sql.ts; packages/sdk/test/builtins-migration.test.mjs checks it still matches.
DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM haku_v1.widget_definitions WHERE key NOT LIKE 'haku.%') THEN
    RAISE EXCEPTION 'This database holds imported or extension widgets in package format version 1. Reset it before upgrading to format version 2.';
  END IF;
END
$guard$;

DO $drop$
DECLARE
  name text;
BEGIN
  FOR name IN SELECT conname FROM pg_constraint
    WHERE conrelid = 'haku_v1.widget_versions'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%formatVersion%'
  LOOP
    EXECUTE format('ALTER TABLE haku_v1.widget_versions DROP CONSTRAINT %I', name);
  END LOOP;
END
$drop$;
`]
for (const { package: pkg } of Object.values(builtins)) {
  const entry = ids[pkg.key]
  if (!entry) throw new Error(`No seed ids for ${pkg.key}.`)
  const [definition, version] = entry
  parts.push(`INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ('${definition}', '${pkg.release}');
INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact)
VALUES ('${definition}', '${version}', '${pkg.release}', '${widgetPackageDigest(pkg)}', $widget$
${JSON.stringify(pkg, null, 2)}
$widget$::jsonb);
UPDATE haku_v1.widget_definitions SET active_version_id = '${version}', previous_version_id = NULL WHERE id = '${definition}';
UPDATE haku_v1.display_revision_widgets SET version_id = '${version}' WHERE definition_id = '${definition}';
`)
}
parts.push(`DELETE FROM haku_v1.widget_versions WHERE artifact->'formatVersion' = '1'::jsonb;
ALTER TABLE haku_v1.widget_versions ADD CONSTRAINT widget_versions_artifact_check CHECK (
  jsonb_typeof(artifact) = 'object'
  AND artifact ? 'formatVersion' AND artifact ? 'release'
  AND artifact->'formatVersion' = '2'::jsonb
  AND artifact->>'release' = release
);`)
console.log(parts.join('\n'))
