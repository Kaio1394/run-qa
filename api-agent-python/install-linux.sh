#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Run-QA Agent (Python) — Instalador Linux (systemd background service)
# ==============================================================================
# Uso interativo:
#   sudo bash install-linux.sh
#
# Uso com parâmetros:
#   sudo bash install-linux.sh --port 9043 --jwt-secret "SEU_SEGREDO" \
#     --jwt-issuer "run-qa-api" --install-dir "/opt/run-qa-agent-python" \
#     --service-name "run-qa-agent-python" --non-interactive
#
# Desinstalar:
#   sudo bash install-linux.sh --uninstall --service-name "run-qa-agent-python"
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

SERVICE_NAME="run-qa-agent-python"
INSTALL_DIR="/opt/run-qa-agent-python"
APP_PORT="9043"
JWT_SECRET=""
JWT_ISSUER="run-qa-api"
CORS_ORIGINS="*"
SCRIPT_SHELL="/bin/bash"
DEFAULT_TIMEOUT="300"
MAX_TIMEOUT="1800"
RUN_USER="root"
NON_INTERACTIVE="false"
UNINSTALL="false"

usage() {
  cat <<EOF
Uso: sudo bash install-linux.sh [opções]

Opções:
  --port <porta>               Porta HTTP do agente (padrão: 9043)
  --jwt-secret <segredo>       Mesmo JWT_SECRET do backend principal (run-qa-api)
  --jwt-issuer <issuer>        Issuer do JWT (padrão: run-qa-api)
  --cors-origins <origens>     Origens CORS permitidas (padrão: *)
  --shell <caminho>            Shell padrão para scripts (padrão: /bin/bash)
  --service-name <nome>        Nome do serviço systemd (padrão: run-qa-agent-python)
  --install-dir <diretorio>    Pasta de instalação (padrão: /opt/run-qa-agent-python)
  --user <usuario>             Usuário Linux que executará o serviço (padrão: root)
  --non-interactive            Não solicita confirmação interativa
  --uninstall                  Para, desabilita e remove o serviço systemd
  -h, --help                   Exibe esta ajuda
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) APP_PORT="$2"; shift 2 ;;
    --jwt-secret) JWT_SECRET="$2"; shift 2 ;;
    --jwt-issuer) JWT_ISSUER="$2"; shift 2 ;;
    --cors-origins) CORS_ORIGINS="$2"; shift 2 ;;
    --shell) SCRIPT_SHELL="$2"; shift 2 ;;
    --service-name) SERVICE_NAME="$2"; shift 2 ;;
    --install-dir) INSTALL_DIR="$2"; shift 2 ;;
    --user) RUN_USER="$2"; shift 2 ;;
    --non-interactive) NON_INTERACTIVE="true"; shift ;;
    --uninstall) UNINSTALL="true"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Opção desconhecida: $1"; usage; exit 1 ;;
  esac
done

if [[ "$EUID" -ne 0 ]]; then
  echo "Erro: execute este instalador como root (ex.: sudo bash install-linux.sh)."
  exit 1
fi

if [[ "$UNINSTALL" == "true" ]]; then
  echo "Removendo serviço ${SERVICE_NAME}..."
  systemctl stop "${SERVICE_NAME}" 2>/dev/null || true
  systemctl disable "${SERVICE_NAME}" 2>/dev/null || true
  rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
  systemctl daemon-reload
  echo "Serviço ${SERVICE_NAME} removido. (Pasta ${INSTALL_DIR} mantida para segurança.)"
  exit 0
fi

# Carrega valores existentes se for uma reinstalação/atualização
if [[ -f "${INSTALL_DIR}/environment" && -z "$JWT_SECRET" ]]; then
  EXISTING_SECRET=$(grep '^JWT_SECRET=' "${INSTALL_DIR}/environment" | cut -d'=' -f2- || true)
  if [[ -n "$EXISTING_SECRET" ]]; then
    JWT_SECRET="$EXISTING_SECRET"
  fi
fi

# Modo interativo
if [[ "$NON_INTERACTIVE" != "true" ]]; then
  echo "============================================================"
  echo "  Instalador Linux — Run-QA Agent (Python / FastAPI)"
  echo "============================================================"

  read -r -p "Nome do serviço systemd [${SERVICE_NAME}]: " input_svc
  SERVICE_NAME="${input_svc:-$SERVICE_NAME}"

  read -r -p "Diretório de instalação [${INSTALL_DIR}]: " input_dir
  INSTALL_DIR="${input_dir:-$INSTALL_DIR}"

  read -r -p "Porta HTTP do agente [${APP_PORT}]: " input_port
  APP_PORT="${input_port:-$APP_PORT}"

  if [[ -n "$JWT_SECRET" ]]; then
    read -r -p "JWT_SECRET compartilhado com o backend [manter atual]: " input_secret
    JWT_SECRET="${input_secret:-$JWT_SECRET}"
  else
    read -r -p "JWT_SECRET compartilhado com o backend [gerar aleatório se vazio]: " input_secret
    JWT_SECRET="${input_secret:-}"
  fi

  read -r -p "JWT_ISSUER [${JWT_ISSUER}]: " input_issuer
  JWT_ISSUER="${input_issuer:-$JWT_ISSUER}"

  read -r -p "CORS allowed origins [${CORS_ORIGINS}]: " input_cors
  CORS_ORIGINS="${input_cors:-$CORS_ORIGINS}"

  read -r -p "Usuário Linux do serviço [${RUN_USER}]: " input_user
  RUN_USER="${input_user:-$RUN_USER}"
fi

if [[ -z "$JWT_SECRET" ]]; then
  JWT_SECRET=$(openssl rand -hex 32)
  echo "Aviso: JWT_SECRET gerado automaticamente: ${JWT_SECRET}"
  echo "       Configure o mesmo JWT_SECRET no backend principal (run-qa-api)."
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Erro: python3 não encontrado. Instale o Python 3.10+ antes de continuar."
  exit 1
fi

if ! id -u "$RUN_USER" >/dev/null 2>&1; then
  echo "Erro: usuário Linux '${RUN_USER}' não existe."
  exit 1
fi

if [[ ! -d "${SCRIPT_DIR}/app" || ! -f "${SCRIPT_DIR}/requirements.txt" ]]; then
  echo "Erro: execute o instalador dentro da pasta api-agent-python (onde existem app/ e requirements.txt)."
  exit 1
fi

echo ""
echo "[1/5] Copiando arquivos para ${INSTALL_DIR}..."
mkdir -p "${INSTALL_DIR}"
rm -rf "${INSTALL_DIR}/app"
cp -r "${SCRIPT_DIR}/app" "${INSTALL_DIR}/app"
cp "${SCRIPT_DIR}/requirements.txt" "${INSTALL_DIR}/requirements.txt"
if [[ -d "${SCRIPT_DIR}/wheels" ]]; then
  rm -rf "${INSTALL_DIR}/wheels"
  cp -r "${SCRIPT_DIR}/wheels" "${INSTALL_DIR}/wheels"
fi

echo "[2/5] Preparando ambiente virtual Python (.venv)..."
if [[ ! -x "${INSTALL_DIR}/.venv/bin/python" ]]; then
  if ! python3 -m venv "${INSTALL_DIR}/.venv" 2>/dev/null; then
    if command -v apt-get >/dev/null 2>&1; then
      echo "Instalando python3-venv via apt-get..."
      apt-get update -qq && apt-get install -y -qq python3-venv
      python3 -m venv "${INSTALL_DIR}/.venv"
    else
      echo "Erro: falha ao criar venv. Instale o pacote python3-venv da sua distribuição."
      exit 1
    fi
  fi
fi

echo "[3/5] Instalando dependências Python..."
if [[ -d "${INSTALL_DIR}/wheels" ]]; then
  echo "Modo offline detectado (usando pasta wheels/ local, sem acesso à internet)..."
  "${INSTALL_DIR}/.venv/bin/pip" install --no-index --find-links="${INSTALL_DIR}/wheels" -r "${INSTALL_DIR}/requirements.txt"
else
  "${INSTALL_DIR}/.venv/bin/pip" install --quiet --upgrade pip
  "${INSTALL_DIR}/.venv/bin/pip" install --quiet -r "${INSTALL_DIR}/requirements.txt"
fi

echo "[4/5] Gravando configurações e serviço systemd (${SERVICE_NAME})..."
umask 077
cat > "${INSTALL_DIR}/environment" <<EOF
APP_PORT=${APP_PORT}
JWT_SECRET=${JWT_SECRET}
JWT_ISSUER=${JWT_ISSUER}
APP_CORS_ORIGINS=${CORS_ORIGINS}
AGENT_SCRIPT_SHELL=${SCRIPT_SHELL}
AGENT_SCRIPT_DEFAULT_TIMEOUT=${DEFAULT_TIMEOUT}
AGENT_SCRIPT_MAX_TIMEOUT=${MAX_TIMEOUT}
AGENT_SCRIPT_MAX_OUTPUT_BYTES=1048576
AGENT_SCRIPT_HISTORY_LIMIT=100
EOF
umask 022

chown -R "${RUN_USER}:${RUN_USER}" "${INSTALL_DIR}"
chmod 640 "${INSTALL_DIR}/environment"

cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Run-QA Python Agent (${SERVICE_NAME})
After=network.target

[Service]
Type=simple
User=${RUN_USER}
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${INSTALL_DIR}/environment
ExecStart=${INSTALL_DIR}/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port ${APP_PORT}
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

echo "[5/5] Ativando e iniciando serviço em background..."
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}" >/dev/null
systemctl restart "${SERVICE_NAME}"

echo "Aguardando checkhealth em http://127.0.0.1:${APP_PORT}/api/v1/public/health ..."
HEALTH_OK="false"
for _ in $(seq 1 15); do
  if RESP=$(curl -fsS "http://127.0.0.1:${APP_PORT}/api/v1/public/health" 2>/dev/null); then
    echo "OK: ${RESP}"
    HEALTH_OK="true"
    break
  fi
  sleep 1
done

if [[ "$HEALTH_OK" != "true" ]]; then
  echo "Aviso: o serviço não respondeu ao healthcheck dentro de 15s. Últimos logs:"
  journalctl -u "${SERVICE_NAME}" -n 25 --no-pager || true
  exit 1
fi

echo ""
echo "============================================================"
echo "  Instalação concluída com sucesso!"
echo "  Serviço:   ${SERVICE_NAME} (systemd em background)"
echo "  Health:    http://<IP_DO_SERVIDOR>:${APP_PORT}/api/v1/public/health"
echo "  Swagger:   http://<IP_DO_SERVIDOR>:${APP_PORT}/docs"
echo ""
echo "  Comandos úteis:"
echo "    systemctl status ${SERVICE_NAME}"
echo "    journalctl -u ${SERVICE_NAME} -f"
echo "    systemctl restart ${SERVICE_NAME}"
echo "    sudo bash install-linux.sh --uninstall --service-name ${SERVICE_NAME}"
echo "============================================================"
