#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Run-QA Backend (Python 3.6+ Zero-Dependencies + SQLite) - Instalador Linux
# Compativel com RHEL 8/9, Rocky, Alma, CentOS, Ubuntu e Debian (100% Offline)
# ==============================================================================

DEFAULT_PORT="8091"
DEFAULT_JWT_SECRET="33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04"
DEFAULT_JWT_ISSUER="run-qa-api"
DEFAULT_CORS_ORIGINS="*"
DEFAULT_REGISTRATION_ENABLED="false"
DEFAULT_ADMIN_USER="admin"
DEFAULT_ADMIN_PASSWORD="admin123"
DEFAULT_SERVICE_NAME="run-qa-backend-python"
DEFAULT_INSTALL_DIR="/opt/run-qa-backend-python"
DEFAULT_RUN_USER="root"

APP_PORT="${APP_PORT:-$DEFAULT_PORT}"
JWT_SECRET="${JWT_SECRET:-$DEFAULT_JWT_SECRET}"
JWT_ISSUER="${JWT_ISSUER:-$DEFAULT_JWT_ISSUER}"
CORS_ORIGINS="${CORS_ORIGINS:-$DEFAULT_CORS_ORIGINS}"
REGISTRATION_ENABLED="${REGISTRATION_ENABLED:-$DEFAULT_REGISTRATION_ENABLED}"
ADMIN_USER="${ADMIN_USER:-$DEFAULT_ADMIN_USER}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-$DEFAULT_ADMIN_PASSWORD}"
SERVICE_NAME="${SERVICE_NAME:-$DEFAULT_SERVICE_NAME}"
INSTALL_DIR="${INSTALL_DIR:-$DEFAULT_INSTALL_DIR}"
RUN_USER="${RUN_USER:-$DEFAULT_RUN_USER}"
NON_INTERACTIVE="false"
UNINSTALL="false"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<EOF
Uso: bash install-linux.sh [opcoes]

Opcoes:
  --port PORT              Porta HTTP do backend (padrao: ${DEFAULT_PORT})
  --jwt-secret SECRET      Secret JWT compartilhado com os agentes Run-QA
  --jwt-issuer ISSUER      Issuer JWT (padrao: ${DEFAULT_JWT_ISSUER})
  --cors-origins ORIGINS   Origens CORS permitidas (padrao: ${DEFAULT_CORS_ORIGINS})
  --registration BOOL      Permite cadastro publico: true/false (padrao: ${DEFAULT_REGISTRATION_ENABLED})
  --admin-user USER        Usuario ADMIN inicial criado na instalacao (padrao: ${DEFAULT_ADMIN_USER})
  --admin-password PASS    Senha do usuario ADMIN inicial (padrao: ${DEFAULT_ADMIN_PASSWORD})
  --service-name NAME      Nome do servico systemd (padrao: ${DEFAULT_SERVICE_NAME})
  --install-dir DIR        Diretorio de instalacao (padrao: ${DEFAULT_INSTALL_DIR})
  --user USER              Usuario Linux que executara o servico (padrao: ${DEFAULT_RUN_USER})
  --non-interactive        Nao faz perguntas interativas
  --uninstall              Remove o servico systemd (preserva data/ ou remove com rm -rf manual)
  -h, --help               Mostra esta ajuda

Exemplo (RHEL 8 / Offline):
  bash install-linux.sh --port 8091 --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" --non-interactive
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) APP_PORT="$2"; shift 2 ;;
    --jwt-secret) JWT_SECRET="$2"; shift 2 ;;
    --jwt-issuer) JWT_ISSUER="$2"; shift 2 ;;
    --cors-origins) CORS_ORIGINS="$2"; shift 2 ;;
    --registration) REGISTRATION_ENABLED="$2"; shift 2 ;;
    --admin-user) ADMIN_USER="$2"; shift 2 ;;
    --admin-password) ADMIN_PASSWORD="$2"; shift 2 ;;
    --service-name) SERVICE_NAME="$2"; shift 2 ;;
    --install-dir) INSTALL_DIR="$2"; shift 2 ;;
    --user) RUN_USER="$2"; shift 2 ;;
    --non-interactive) NON_INTERACTIVE="true"; shift ;;
    --uninstall) UNINSTALL="true"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "[ERRO] Opcao desconhecida: $1" >&2; usage; exit 1 ;;
  esac
done

if [[ "${EUID}" -ne 0 ]]; then
  echo "[ERRO] Execute este instalador como root (ex.: sudo bash install-linux.sh ...)." >&2
  exit 1
fi

if [[ "${UNINSTALL}" == "true" ]]; then
  echo "[1/3] Parando e desabilitando servico ${SERVICE_NAME}..."
  systemctl stop "${SERVICE_NAME}" 2>/dev/null || true
  systemctl disable "${SERVICE_NAME}" 2>/dev/null || true
  rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
  systemctl daemon-reload
  echo "[2/3] Removendo diretorio ${INSTALL_DIR}..."
  rm -rf "${INSTALL_DIR}"
  echo "[3/3] Desinstalacao concluida."
  exit 0
fi

if [[ ! -f "${SCRIPT_DIR}/server.py" ]]; then
  echo "[ERRO] Arquivo server.py nao encontrado em ${SCRIPT_DIR}." >&2
  exit 1
fi

PYTHON_BIN="$(command -v python3 || command -v python3.6 || true)"
if [[ -z "${PYTHON_BIN}" ]]; then
  echo "[ERRO] python3 nao encontrado no PATH." >&2
  exit 1
fi

PYTHON_VER="$("${PYTHON_BIN}" -c 'import sys; print("%d.%d.%d" % sys.version_info[:3])')"
echo "Python detectado: ${PYTHON_BIN} (v${PYTHON_VER}) - Zero dependencias externas (SQLite nativo)!"

if [[ "${NON_INTERACTIVE}" != "true" ]]; then
  echo ""
  echo "=== Instalador Run-QA Backend (Python 3.6+ Zero-Dependencias) ==="
  read -r -p "Porta HTTP [${APP_PORT}]: " input_port
  APP_PORT="${input_port:-$APP_PORT}"

  read -r -p "JWT Secret [${JWT_SECRET}]: " input_secret
  JWT_SECRET="${input_secret:-$JWT_SECRET}"

  read -r -p "JWT Issuer [${JWT_ISSUER}]: " input_issuer
  JWT_ISSUER="${input_issuer:-$JWT_ISSUER}"

  read -r -p "CORS Origins [${CORS_ORIGINS}]: " input_cors
  CORS_ORIGINS="${input_cors:-$CORS_ORIGINS}"

  read -r -p "Usuario ADMIN inicial [${ADMIN_USER}]: " input_admin_user
  ADMIN_USER="${input_admin_user:-$ADMIN_USER}"

  read -r -p "Senha ADMIN inicial [${ADMIN_PASSWORD}]: " input_admin_pass
  ADMIN_PASSWORD="${input_admin_pass:-$ADMIN_PASSWORD}"

  read -r -p "Nome do servico systemd [${SERVICE_NAME}]: " input_svc
  SERVICE_NAME="${input_svc:-$SERVICE_NAME}"

  read -r -p "Diretorio de instalacao [${INSTALL_DIR}]: " input_dir
  INSTALL_DIR="${input_dir:-$INSTALL_DIR}"

  read -r -p "Usuario do servico [${RUN_USER}]: " input_user
  RUN_USER="${input_user:-$RUN_USER}"
fi

echo ""
echo "[1/5] Copiando server.py para ${INSTALL_DIR}..."
mkdir -p "${INSTALL_DIR}/data"
cp -f "${SCRIPT_DIR}/server.py" "${INSTALL_DIR}/server.py"
chmod 755 "${INSTALL_DIR}/server.py"

echo "[2/5] Gravando arquivo de configuracao ${INSTALL_DIR}/environment..."
cat > "${INSTALL_DIR}/environment" <<EOF
HOST=0.0.0.0
APP_PORT=${APP_PORT}
PORT=${APP_PORT}
APP_DB_PATH=${INSTALL_DIR}/data/run_qa_db.sqlite
JWT_SECRET=${JWT_SECRET}
JWT_ISSUER=${JWT_ISSUER}
JWT_EXPIRATION=86400000
APP_CORS_ORIGINS=${CORS_ORIGINS}
CORS_ORIGINS=${CORS_ORIGINS}
APP_REGISTRATION_ENABLED=${REGISTRATION_ENABLED}
APP_ADMIN_USERNAME=${ADMIN_USER}
APP_ADMIN_PASSWORD=${ADMIN_PASSWORD}
PYTHONUNBUFFERED=1
EOF
chmod 640 "${INSTALL_DIR}/environment"
if id "${RUN_USER}" >/dev/null 2>&1; then
  chown -R "${RUN_USER}:${RUN_USER}" "${INSTALL_DIR}"
fi

echo "[3/5] Criando servico systemd /etc/systemd/system/${SERVICE_NAME}.service..."
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Run-QA Backend API (Python 3.6+ Zero-Dependencies + SQLite)
After=network.target

[Service]
Type=simple
User=${RUN_USER}
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${INSTALL_DIR}/environment
ExecStart=${PYTHON_BIN} ${INSTALL_DIR}/server.py
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

echo "[4/5] Habilitando e iniciando servico ${SERVICE_NAME}..."
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}" >/dev/null
systemctl restart "${SERVICE_NAME}"

if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
  echo "Liberando porta ${APP_PORT}/tcp no firewalld..."
  firewall-cmd --permanent --add-port="${APP_PORT}/tcp" >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

echo "[5/5] Validando healthcheck em http://127.0.0.1:${APP_PORT}/actuator/health ..."
HEALTH_OK="false"
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if "${PYTHON_BIN}" -c "import urllib.request; r = urllib.request.urlopen('http://127.0.0.1:${APP_PORT}/actuator/health', timeout=2); print(r.read().decode('utf-8'))" 2>/dev/null; then
    HEALTH_OK="true"
    break
  fi
  sleep 1
done

if [[ "${HEALTH_OK}" != "true" ]]; then
  echo "[ERRO] O backend nao respondeu ao healthcheck. Verifique os logs:" >&2
  echo "  journalctl -u ${SERVICE_NAME} -n 50 --no-pager" >&2
  exit 1
fi

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || hostname)"
echo ""
echo "=================================================================="
echo " Run-QA Backend (Python 3.6+ Stdlib) instalado e ativo!"
echo "=================================================================="
echo " Servico     : ${SERVICE_NAME}"
echo " Banco SQLite: ${INSTALL_DIR}/data/run_qa_db.sqlite"
echo " Admin Inicial: ${ADMIN_USER} (cadastro publico desativado)"
echo " URL Local   : http://127.0.0.1:${APP_PORT}"
echo " URL Rede    : http://${HOST_IP}:${APP_PORT}"
echo " Healthcheck : http://${HOST_IP}:${APP_PORT}/actuator/health"
echo " Logs        : journalctl -u ${SERVICE_NAME} -f"
echo " Parar       : systemctl stop ${SERVICE_NAME}"
echo " Reiniciar   : systemctl restart ${SERVICE_NAME}"
echo "=================================================================="
