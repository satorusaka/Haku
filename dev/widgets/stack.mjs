// HAK-186. Keep Compose input closed so a checkout never inherits a live .env or override.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const roles = ['db_bootstrap_password', 'db_migration_password', 'db_app_password']
const image = 'postgres:18.7-alpine3.24@sha256:ff64c9e3bdf8e2120107d3559de8db314e8305f7e38c5105903c6295876738ff'

export function plan(id, base, firstPort) {
  assert.match(id, /^[a-f0-9]{24}$/)
  assert.ok(Number.isInteger(firstPort) && firstPort >= 20000 && firstPort <= 65534, 'Invalid local UI port pair')
  const name = 'haku-lab-' + id
  const directory = join(base, '.env.local', name)
  const ports = [firstPort, firstPort + 1]
  return {
    directory,
    ports,
    browser: {
      profile: join(directory, 'browser'),
      origins: ports.map(port => 'http://127.0.0.1:' + port),
      scope: '/' + name + '/display/',
      indexedDB: name + '-snapshots',
      cachePrefix: name + '-shell-',
    },
    compose: {
      name,
      services: {
        db: {
          image,
          environment: {
            POSTGRES_USER: 'haku_bootstrap',
            POSTGRES_DB: 'haku_widgets_' + id,
            POSTGRES_PASSWORD_FILE: '/run/secrets/db_bootstrap_password',
            POSTGRES_INITDB_ARGS: '--locale-provider=builtin --builtin-locale=C.UTF-8',
          },
          healthcheck: {
            test: ['CMD', 'pg_isready', '-h', '127.0.0.1', '-U', 'haku_bootstrap', '-d', 'haku_widgets_' + id],
            interval: '3s', timeout: '5s', retries: 20,
          },
          networks: ['private'],
          secrets: roles,
          volumes: [
            { type: 'volume', source: 'pgdata', target: '/var/lib/postgresql' },
            { type: 'bind', source: resolve(base, '../../deploy/postgres-init'), target: '/docker-entrypoint-initdb.d', read_only: true, bind: { create_host_path: false } },
          ],
        },
      },
      networks: { private: { internal: true } },
      volumes: { pgdata: {} },
      secrets: Object.fromEntries(roles.map(role => [role, { file: join(directory, role) }])),
    },
  }
}

export function checkEnvironment(env) {
  for (const key of Object.keys(env)) {
    if (/^(DATABASE_URL$|HAKU_|PG[A-Z]|COMPOSE_|DOCKER_)/.test(key)) {
      throw Error('Refusing inherited deployment settings: ' + key)
    }
  }
}

export function checkSecrets(values) {
  assert.equal(values.length, roles.length)
  assert.equal(new Set(values).size, roles.length, 'Each role needs a unique local credential')
  if (!values.every(value => /^[a-f0-9]{64}$/.test(value))) throw Error('Invalid local credential')
}

export async function checkPorts(ports, probe = probeLocalPort) {
  for (const port of ports) await probe(port)
}

function probeLocalPort(port) {
  return new Promise((done, fail) => {
    const server = createServer(socket => socket.destroy())
    server.on('error', fail)
    server.listen(port, '127.0.0.1', () => server.close(done))
  })
}

function assertPrivate(path, directory = false, secret = false) {
  const stat = lstatSync(path)
  assert.ok(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1, 'Invalid local state path')
  assert.ok(stat.uid === process.getuid() && !(stat.mode & (secret ? 0o033 : 0o077)), 'Expected private local state')
}

function readPlan(base, slot) {
  assert.match(slot, /^[a-z][a-z0-9-]{0,23}$/)
  const root = join(base, '.env.local')
  assertPrivate(root, true)
  const file = join(root, slot + '.json')
  assertPrivate(file)
  const { id, firstPort, checkout } = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(checkout, base, 'Create fresh state for this checkout')
  const state = plan(id, base, firstPort)
  assertPrivate(state.directory, true)
  checkSecrets(roles.map(role => {
    const path = join(state.directory, role)
    assertPrivate(path, false, true)
    return readFileSync(path, 'utf8')
  }))
  return state
}

function init(base, slot, port) {
  assert.match(slot, /^[a-z][a-z0-9-]{0,23}$/)
  const id = randomBytes(12).toString('hex')
  const firstPort = Number(port)
  const state = plan(id, base, firstPort)
  const root = join(base, '.env.local')
  mkdirSync(root, { recursive: true, mode: 0o700 })
  assertPrivate(root, true)
  const file = join(root, slot + '.json')
  const options = { flag: 'wx', mode: 0o600 }
  writeFileSync(file, JSON.stringify({ id, firstPort, checkout: base }), options)
  mkdirSync(state.directory, { mode: 0o700 })
  for (const role of roles) {
    const path = join(state.directory, role)
    writeFileSync(path, randomBytes(32).toString('hex'), options)
    // Compose bind mounts the files under /run/secrets for the postgres user.
    // Both enclosing directories on the host remain 0700.
    chmodSync(path, 0o444)
  }
}

export function composeArgs(name, operation) {
  const commands = { config: ['config', '--quiet'], start: ['up', '--wait', 'db'], stop: ['stop', 'db'], status: ['ps', 'db'] }
  assert.ok(Object.hasOwn(commands, operation), 'Use init, check, config, start, status or stop')
  return ['--host', 'unix:///var/run/docker.sock', 'compose', '--env-file', '/dev/null', '-p', name, '-f', '-', ...commands[operation]]
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [, , operation, slot, port] = process.argv
  checkEnvironment(process.env)
  const base = realpathSync(here)
  assert.ok(!base.includes('$'), 'Compose path cannot contain interpolation')
  if (operation === 'init') init(base, slot, port)
  const state = readPlan(base, slot)
  if (operation === 'check' || operation === 'start') await checkPorts(state.ports)
  console.log({ project: state.compose.name, browser: state.browser })
  if (!['init', 'check'].includes(operation)) {
    execFileSync('docker', composeArgs(state.compose.name, operation), {
      cwd: base, input: JSON.stringify(state.compose), stdio: ['pipe', 'inherit', 'inherit'],
    })
  }
}
