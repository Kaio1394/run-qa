#!/usr/bin/env bash
set -euo pipefail

APP_SLUG="run-qa-agent"
APP_DIR="/app/$APP_SLUG"
AGENT_DOMAIN="${AGENT_DOMAIN:-run-qa-agent.72-60-158-216.sslip.io}"
PORT=9042

id -u deploy &>/dev/null || useradd -m -s /bin/bash deploy
mkdir -p "$APP_DIR"
chown -R deploy:deploy "$APP_DIR"

if [ ! -f "$APP_DIR/environment" ]; then
  umask 077
  cat > "$APP_DIR/environment" <<EOF
APP_PORT=$PORT
JWT_SECRET=${JWT_SECRET:-run-qa-default-secret-key-must-be-at-least-32-bytes-long}
JWT_ISSUER=run-qa-api
APP_CORS_ORIGINS=*
AGENT_SCRIPT_SHELL=/bin/bash
AGENT_SCRIPT_DEFAULT_TIMEOUT=300
AGENT_SCRIPT_MAX_TIMEOUT=1800
AGENT_SCRIPT_MAX_OUTPUT_BYTES=1048576
AGENT_SCRIPT_MAX_CONCURRENT_JOBS=4
AGENT_SCRIPT_HISTORY_LIMIT=100
EOF
  chown root:deploy "$APP_DIR/environment"
  chmod 640 "$APP_DIR/environment"
fi

cat > "/etc/sudoers.d/${APP_SLUG}-deploy" <<EOF
deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart ${APP_SLUG}, /usr/bin/systemctl is-active ${APP_SLUG}
EOF
chmod 440 "/etc/sudoers.d/${APP_SLUG}-deploy"

cp "$(dirname "$0")/${APP_SLUG}.service" "/etc/systemd/system/${APP_SLUG}.service"
systemctl daemon-reload
systemctl enable "${APP_SLUG}"
