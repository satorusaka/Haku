#!/usr/bin/env bash
set -Eeuo pipefail

app_password=$(</run/secrets/db_app_password)
app_password=${app_password%$'\r'}
if [[ -z "$app_password" || "$app_password" == *$'\n'* || "$app_password" == *$'\r'* ]]; then
  echo 'The Haku database password must be one nonempty line.' >&2
  exit 1
fi

HAKU_APP_PASSWORD="$app_password" psql -X --no-password --set ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password HAKU_APP_PASSWORD
CREATE ROLE haku_app LOGIN PASSWORD :'app_password';
ALTER DATABASE haku OWNER TO haku_app;
REVOKE CONNECT ON DATABASE haku FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
