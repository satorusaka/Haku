#!/usr/bin/env bash
set -Eeuo pipefail

read_password() {
  local password
  password=$(<"$1")
  password=${password%$'\r'}
  if [[ -z "$password" || "$password" == *$'\n'* || "$password" == *$'\r'* ]]; then
    echo 'Each Haku database password must be one nonempty line.' >&2
    return 1
  fi
  printf '%s' "$password"
}

app_password=$(read_password /run/secrets/db_app_password)
migration_password=$(read_password /run/secrets/db_migration_password)

HAKU_APP_PASSWORD="$app_password" HAKU_MIGRATION_PASSWORD="$migration_password" \
  psql -X --no-password --set ON_ERROR_STOP=1 --set database="$POSTGRES_DB" \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password HAKU_APP_PASSWORD
\getenv migration_password HAKU_MIGRATION_PASSWORD
BEGIN;
CREATE ROLE haku_migrator LOGIN PASSWORD :'migration_password';
CREATE ROLE haku_app LOGIN PASSWORD :'app_password';
ALTER DATABASE :"database" OWNER TO haku_migrator;
REVOKE ALL ON DATABASE :"database" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"database" TO haku_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
COMMIT;
SQL
