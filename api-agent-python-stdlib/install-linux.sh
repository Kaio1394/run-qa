#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Run-QA Agent (Python 3.6+ Zero-Dependencies) - Instalador Linux (systemd)
# Compativel com RHEL 8/9, Rocky, Alma, CentOS, Ubuntu e Debian (100% Offline)
# ==============================================================================

DEFAULT_PORT="9043"
DEFAULT_JWT_SECRET="33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04"
DEFAULT_JWT_ISSUER="run-qa-api"
DEFAULT_CORS_ORIGINS="*"
DEFAULT_SERVICE_NAME="run-qa-agent-py36"
DEFAULT_INSTALL_DIR="/opt/run-qa-agent-py36"
DEFAULT_RUN_USER="root"
DEFAULT_TIBRV_LIB_PATH=""

APP_PORT="${APP_PORT:-$DEFAULT_PORT}"
JWT_SECRET="${JWT_SECRET:-$DEFAULT_JWT_SECRET}"
JWT_ISSUER="${JWT_ISSUER:-$DEFAULT_JWT_ISSUER}"
CORS_ORIGINS="${CORS_ORIGINS:-$DEFAULT_CORS_ORIGINS}"
SERVICE_NAME="${SERVICE_NAME:-$DEFAULT_SERVICE_NAME}"
INSTALL_DIR="${INSTALL_DIR:-$DEFAULT_INSTALL_DIR}"
RUN_USER="${RUN_USER:-$DEFAULT_RUN_USER}"
TIBRV_LIB_PATH="${TIBRV_LIB_PATH:-$DEFAULT_TIBRV_LIB_PATH}"
NON_INTERACTIVE="false"
UNINSTALL="false"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

usage() {
  cat <<EOF
Uso: bash install-linux.sh [opcoes]

Opcoes:
  --port PORT              Porta HTTP do agente (padrao: ${DEFAULT_PORT})
  --jwt-secret SECRET      Secret JWT compartilhado com o backend Run-QA
  --jwt-issuer ISSUER      Issuer JWT esperado (padrao: ${DEFAULT_JWT_ISSUER})
  --cors-origins ORIGINS   Origens CORS permitidas (padrao: ${DEFAULT_CORS_ORIGINS})
  --service-name NAME      Nome do servico systemd (padrao: ${DEFAULT_SERVICE_NAME})
  --install-dir DIR        Diretorio de instalacao (padrao: ${DEFAULT_INSTALL_DIR})
  --user USER              Usuario Linux que executara o servico (padrao: ${DEFAULT_RUN_USER})
  --tibrv-lib-path PATH    Caminho da pasta ou arquivo libtibrv64.so/libtibrv.so (opcional)
  --non-interactive        Nao faz perguntas interativas
  --uninstall              Remove o servico systemd e o diretorio de instalacao
  -h, --help               Mostra esta ajuda

Exemplo (RHEL 8 / Offline):
  bash install-linux.sh --port 9043 --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" --non-interactive
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) APP_PORT="$2"; shift 2 ;;
    --jwt-secret) JWT_SECRET="$2"; shift 2 ;;
    --jwt-issuer) JWT_ISSUER="$2"; shift 2 ;;
    --cors-origins) CORS_ORIGINS="$2"; shift 2 ;;
    --service-name) SERVICE_NAME="$2"; shift 2 ;;
    --install-dir) INSTALL_DIR="$2"; shift 2 ;;
    --user) RUN_USER="$2"; shift 2 ;;
    --tibrv-lib-path) TIBRV_LIB_PATH="$2"; shift 2 ;;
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

if [[ ! -f "${SCRIPT_DIR}/agent.py" ]]; then
  echo "[ERRO] Arquivo agent.py nao encontrado em ${SCRIPT_DIR}." >&2
  exit 1
fi

PYTHON_BIN="$(command -v python3 || command -v python3.6 || true)"
if [[ -z "${PYTHON_BIN}" ]]; then
  echo "[ERRO] python3 nao encontrado no PATH." >&2
  exit 1
fi

PYTHON_VER="$("${PYTHON_BIN}" -c 'import sys; print("%d.%d.%d" % sys.version_info[:3])')"
echo "Python detectado: ${PYTHON_BIN} (v${PYTHON_VER}) - Zero dependencias externas!"

if [[ "${NON_INTERACTIVE}" != "true" ]]; then
  echo ""
  echo "=== Instalador Run-QA Agent (Python 3.6+ Zero-Dependencias) ==="
  read -r -p "Porta HTTP [${APP_PORT}]: " input_port
  APP_PORT="${input_port:-$APP_PORT}"

  read -r -p "JWT Secret [${JWT_SECRET}]: " input_secret
  JWT_SECRET="${input_secret:-$JWT_SECRET}"

  read -r -p "JWT Issuer [${JWT_ISSUER}]: " input_issuer
  JWT_ISSUER="${input_issuer:-$JWT_ISSUER}"

  read -r -p "Nome do servico systemd [${SERVICE_NAME}]: " input_svc
  SERVICE_NAME="${input_svc:-$SERVICE_NAME}"

  read -r -p "Diretorio de instalacao [${INSTALL_DIR}]: " input_dir
  INSTALL_DIR="${input_dir:-$INSTALL_DIR}"

  read -r -p "Usuario do servico [${RUN_USER}]: " input_user
  RUN_USER="${input_user:-$RUN_USER}"
fi

echo ""
echo "[1/5] Copiando agent.py para ${INSTALL_DIR}..."
mkdir -p "${INSTALL_DIR}"
cp -f "${SCRIPT_DIR}/agent.py" "${INSTALL_DIR}/agent.py"
chmod 755 "${INSTALL_DIR}/agent.py"

echo "[2/5] Gravando arquivo de configuracao ${INSTALL_DIR}/environment..."
cat > "${INSTALL_DIR}/environment" <<EOF
HOST=0.0.0.0
APP_PORT=${APP_PORT}
PORT=${APP_PORT}
JWT_SECRET=${JWT_SECRET}
JWT_ISSUER=${JWT_ISSUER}
APP_CORS_ORIGINS=${CORS_ORIGINS}
CORS_ORIGINS=${CORS_ORIGINS}
TIBRV_LIB_PATH=${TIBRV_LIB_PATH}
PYTHONUNBUFFERED=1
EOF
chmod 640 "${INSTALL_DIR}/environment"
if id "${RUN_USER}" >/dev/null 2>&1; then
  chown -R "${RUN_USER}:${RUN_USER}" "${INSTALL_DIR}"
fi

echo "[3/5] Criando servico systemd /etc/systemd/system/${SERVICE_NAME}.service..."
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Run-QA Agent (Python 3.6+ Zero-Dependencies)
After=network.target

[Service]
Type=simple
User=${RUN_USER}
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${INSTALL_DIR}/environment
ExecStart=${PYTHON_BIN} ${INSTALL_DIR}/agent.py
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

echo "[5/5] Validando healthcheck em http://127.0.0.1:${APP_PORT}/api/v1/public/health ..."
HEALTH_OK="false"
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if "${PYTHON_BIN}" -c "import urllib.request; r = urllib.request.urlopen('http://127.0.0.1:${APP_PORT}/api/v1/public/health', timeout=2); print(r.read().decode('utf-8'))" 2>/dev/null; then
    HEALTH_OK="true"
    break
  fi
  sleep 1
done

if [[ "${HEALTH_OK}" != "true" ]]; then
  echo "[ERRO] O agente nao respondeu ao healthcheck. Verifique os logs:" >&2
  echo "  journalctl -u ${SERVICE_NAME} -n 50 --no-pager" >&2
  exit 1
fi

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || hostname)"
echo ""
echo "=================================================================="
echo " Run-QA Agent (Python 3.6+ Stdlib) instalado e ativo com sucesso!"
echo "=================================================================="
echo " Servico     : ${SERVICE_NAME}"
echo " URL Local   : http://127.0.0.1:${APP_PORT}"
echo " URL Rede    : http://${HOST_IP}:${APP_PORT}"
echo " Healthcheck : http://${HOST_IP}:${APP_PORT}/api/v1/public/health"
echo " Logs        : journalctl -u ${SERVICE_NAME} -f"
echo " Parar       : systemctl stop ${SERVICE_NAME}"
echo " Reiniciar   : systemctl restart ${SERVICE_NAME}"
echo "=================================================================="
