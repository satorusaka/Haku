import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import type { Client, PoolConfig } from 'pg'
import { V1StartupError, verifyV1Lock } from './database.ts'

const migrationsDirectory = new URL('../../migrations/v1/', import.meta.url)
const schemaGeneration = 1

type Migration = { name: string; sql: string; checksum: string }
type AppliedMigration = Pick<Migration, 'name' | 'checksum'>

export async function readV1Migrations(directory = migrationsDirectory): Promise<Migration[]> {
  const files = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()
  if (!files.length || files.some(name => !/^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    || new Set(files.map(name => name.slice(0, 4))).size !== files.length) {
    throw new V1StartupError('Haku v1 migration filenames must have unique four-digit sequence numbers.')
  }
  return Promise.all(files.map(async name => {
    const sql = await readFile(new URL(name, directory), 'utf8')
    return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') }
  }))
}

/** What a schema check needs. The server keeps it while it runs, so it leaves out the SQL. */
export async function readV1History(directory = migrationsDirectory): Promise<AppliedMigration[]> {
  return (await readV1Migrations(directory)).map(({ name, checksum }) => ({ name, checksum }))
}

async function readApplied(client: Client) {
  const { rows: [marker] } = await client.query<{ generation: number }>(
    'SELECT generation FROM haku_v1.schema_identity WHERE singleton = true',
  )
  if (marker?.generation !== schemaGeneration) throw new V1StartupError('This database is not initialized for Haku v1.')
  const { rows } = await client.query<AppliedMigration>('SELECT name, checksum FROM haku_v1.migrations ORDER BY name COLLATE "C"')
  return rows
}

function verifyHistory(applied: AppliedMigration[], migrations: AppliedMigration[]) {
  if (applied.some(({ name, checksum }, index) => migrations[index]?.name !== name || migrations[index]?.checksum !== checksum)) {
    throw new V1StartupError('The Haku v1 schema migration history does not match this image.')
  }
}

export async function checkV1Schema(client: Client, migrations: AppliedMigration[]) {
  const applied = await readApplied(client)
  verifyHistory(applied, migrations)
  if (applied.length !== migrations.length) throw new V1StartupError('Run the Haku v1 migrations before serving.')
}

/** Whether the database already has exactly these migrations. Reads only, so it needs no ownership of the database. */
export async function v1SchemaIsCurrent(connection: string | PoolConfig, migrations: AppliedMigration[]) {
  const client = new pg.Client({
    ...(typeof connection === 'string' ? { connectionString: connection } : connection), connectionTimeoutMillis: 5000, query_timeout: 5000,
  })
  try {
    await client.connect()
    await checkV1Schema(client, migrations)
    return true
  } catch (error) {
    if (error instanceof V1StartupError) return false
    throw error
  } finally {
    await client.end()
  }
}

/** Whether the database has data that migrations are about to change. A new database has none. */
export async function v1UpdatePending(client: Client, migrations: AppliedMigration[]) {
  const { rows: [schema] } = await client.query<{ exists: boolean }>("SELECT to_regclass('haku_v1.migrations') IS NOT NULL AS exists")
  if (!schema?.exists) return false
  const applied = await readApplied(client)
  verifyHistory(applied, migrations)
  return applied.length < migrations.length
}

export async function checkV1ServingPrivileges(client: Client) {
  const { rows: [role] } = await client.query<{ allowed: boolean }>(`
    SELECT serving_role = current_user
      AND NOT has_database_privilege(current_database(), 'CREATE')
      AND NOT has_schema_privilege('public', 'CREATE')
      AND NOT has_schema_privilege('haku_v1', 'CREATE')
      AND NOT has_table_privilege('haku_v1.migrations', 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
      AND NOT has_table_privilege('haku_v1.schema_identity', 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') AS allowed
    FROM haku_v1.schema_identity WHERE singleton`)
  if (!role?.allowed) throw new V1StartupError('Haku v1 must serve with the restricted database login.')
}

async function checkRoleSeparation(client: Client, servingRole: string) {
  const { rows: [role] } = await client.query<{ identifier: string; allowed: boolean }>(`
    SELECT quote_ident(role.rolname) AS identifier,
      role.rolcanlogin AND role.rolname <> current_user
        AND NOT (role.rolsuper OR role.rolcreatedb OR role.rolcreaterole OR role.rolreplication OR role.rolbypassrls)
        AND NOT pg_has_role(role.oid, current_user, 'MEMBER')
        AND NOT EXISTS (SELECT FROM pg_catalog.pg_database db WHERE db.datname = current_database()
          AND pg_has_role(role.oid, db.datdba, 'MEMBER'))
        AND NOT EXISTS (SELECT FROM pg_catalog.pg_roles privileged
          WHERE (privileged.rolsuper OR privileged.rolcreatedb OR privileged.rolcreaterole
            OR privileged.rolreplication OR privileged.rolbypassrls
            OR privileged.rolname IN ('pg_read_all_data', 'pg_write_all_data'))
          AND pg_has_role(role.oid, privileged.oid, 'MEMBER')) AS allowed
    FROM pg_catalog.pg_roles role WHERE role.rolname = $1`, [servingRole])
  if (!role?.allowed) throw new V1StartupError('Set HAKU_SERVING_ROLE to a separate, unprivileged PostgreSQL login.')
  return role.identifier
}

export async function migrateV1Schema(client: Client, migrations: Migration[], servingRole: string) {
  await client.query('BEGIN')
  try {
    await client.query('SET LOCAL search_path TO pg_catalog')
    await verifyV1Lock(client)
    const role = await checkRoleSeparation(client, servingRole)
    await client.query("SELECT set_config('haku_v1.serving_role', $1, true)", [servingRole])
    const { rows: [schema] } = await client.query<{ exists: boolean; occupied: boolean }>(`
      SELECT EXISTS (SELECT FROM pg_namespace WHERE nspname = 'haku_v1') AS exists,
        EXISTS (SELECT FROM pg_namespace
          WHERE nspname NOT IN ('public', 'information_schema', 'haku_v1') AND nspname !~ '^pg_')
        OR EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public')
        OR EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public')
        OR EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql') AS occupied`)
    if (schema.occupied) throw new V1StartupError('This database contains a preview or another application. Use a fresh, dedicated database for Haku v1.')
    if (!schema.exists) {
      await client.query(`
        CREATE SCHEMA haku_v1;
        REVOKE ALL ON SCHEMA haku_v1 FROM PUBLIC;
        CREATE TABLE haku_v1.migrations (
          name text PRIMARY KEY,
          checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
          applied_at timestamptz NOT NULL DEFAULT now()
        );`)
    }
    const applied = schema.exists ? await readApplied(client) : []
    verifyHistory(applied, migrations)
    for (const { name, sql, checksum } of migrations.slice(applied.length)) {
      // A migration that raises its own error says what the person upgrading has to do first.
      await client.query(sql).catch(error => { throw error.code === 'P0001' ? new V1StartupError(error.message) : error })
      await client.query('INSERT INTO haku_v1.migrations (name, checksum) VALUES ($1, $2)', [name, checksum])
    }
    await checkV1Schema(client, migrations)
    const { rows: [binding] } = await client.query<{ matches: boolean }>(
      'SELECT serving_role = $1::name AS matches FROM haku_v1.schema_identity WHERE singleton', [servingRole],
    )
    if (!binding?.matches) throw new V1StartupError('Use the PostgreSQL serving login bound to this Haku v1 database.')
    await client.query(`GRANT USAGE ON SCHEMA haku_v1 TO ${role}`)
    await client.query(`GRANT SELECT ON haku_v1.schema_identity, haku_v1.migrations TO ${role}`)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  }
}
