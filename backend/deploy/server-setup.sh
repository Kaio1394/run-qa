#!/usr/bin/env bash
set -euo pipefail

APP_SLUG="run-qa-api"
APP_DIR="/app/$APP_SLUG"
API_DOMAIN="${API_DOMAIN:-run-qa-api.72-60-158-216.sslip.io}"
WEB_DOMAIN="${WEB_DOMAIN:-run-qa-web.72-60-158-216.sslip.io}"
PORT=9041
DB_PORT=5480
DB_NAME="run_qa_db"

id -u deploy &>/dev/null || useradd -m -s /bin/bash deploy
mkdir -p "$APP_DIR"
chown -R deploy:deploy "$APP_DIR"

if [ ! -f "$APP_DIR/environment" ]; then
  DB_PASSWORD=$(openssl rand -hex 16)
  umask 077
  cat > "$APP_DIR/environment" <<EOF
APP_PORT=$PORT
APP_DB_URL=jdbc:postgresql://localhost:$DB_PORT/$DB_NAME
APP_DB_USERNAME=app
APP_DB_PASSWORD=$DB_PASSWORD
JWT_SECRET=$(openssl rand -hex 48)
APP_CORS_ORIGINS=https://$WEB_DOMAIN
APP_REGISTRATION_ENABLED=false
EOF
  chown root:deploy "$APP_DIR/environment"
  chmod 640 "$APP_DIR/environment"
fi
set -a; . "$APP_DIR/environment"; set +a

if ! docker ps -a --format '{{.Names}}' | grep -qx "${APP_SLUG}-postgres"; then
  docker run -d --name "${APP_SLUG}-postgres" --restart unless-stopped \
    -e POSTGRES_USER="$APP_DB_USERNAME" -e POSTGRES_PASSWORD="$APP_DB_PASSWORD" -e POSTGRES_DB="$DB_NAME" \
    -p 127.0.0.1:$DB_PORT:5432 -v "${DB_NAME}_pgdata:/var/lib/postgresql/data" postgres:16
fi

cat > "/etc/sudoers.d/${APP_SLUG}-deploy" <<EOF
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart ${APP_SLUG}, /usr/bin/systemctl is-active ${APP_SLUG}
EOF
chmod 440 "/etc/sudoers.d/${APP_SLUG}-deploy"

cp "$(dirname "$0")/${APP_SLUG}.service" "/etc/systemd/system/${APP_SLUG}.service"
systemctl daemon-reload
systemctl enable "${APP_SLUG}"
