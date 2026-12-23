import pg from 'pg'
import type { PoolConfig } from 'pg'
import { V1StartupError } from './database.ts'

type Login = { user: string; password: string }

/**
 * Creates the migration and serving logins on a new database, connected as its administrator. Logins that exist keep
 * their passwords, so an upgrade changes nothing here.
 */
export async function provisionV1Database(connection: PoolConfig, admin: Login, serving: Login) {
  const { user, password, database } = connection
  if (!user || typeof password !== 'string' || !database) throw new V1StartupError('Set the Haku database user, password and name before creating its logins.')
  const client = new pg.Client({ ...connection, ...admin, application_name: 'haku-v1-provision', connectionTimeoutMillis: 5000, query_timeout: 30000 })
  try {
    await client.connect()
    const { rows } = await client.query<{ rolname: string }>('SELECT rolname FROM pg_catalog.pg_roles WHERE rolname = ANY($1)', [[user, serving.user]])
    if (rows.length === 2) return false
    if (rows.length) throw new V1StartupError('Only the ' + rows[0].rolname + ' database login exists. Haku needs both ' + user + ' and ' + serving.user + '.')
    const name = (value: string) => client.escapeIdentifier(value)
    await client.query('BEGIN')
    // A failing statement would otherwise put the passwords in the database's log.
    await client.query("SET LOCAL log_min_error_statement = 'panic'")
    await client.query(`
      CREATE ROLE ${name(user)} LOGIN PASSWORD ${client.escapeLiteral(password)};
      CREATE ROLE ${name(serving.user)} LOGIN PASSWORD ${client.escapeLiteral(serving.password)};
      ALTER DATABASE ${name(database)} OWNER TO ${name(user)};
      REVOKE ALL ON DATABASE ${name(database)} FROM PUBLIC;
      GRANT CONNECT ON DATABASE ${name(database)} TO ${name(serving.user)};
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
    `)
    await client.query('COMMIT')
    return true
  } finally {
    await client.end()
  }
}
