#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Run-QA Backend Python (run-qa-api-python) — Instalador Linux (systemd + SQLite)
# ==============================================================================
# Uso interativo:
#   sudo bash install-linux.sh
#
# Uso com parâmetros (banco SQLite em arquivo — sem Java, sem Docker, sem Postgres):
#   sudo bash install-linux.sh \
#     --port 9041 \
#     --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
#     --non-interactive
#
# Desinstalar:
#   sudo bash install-linux.sh --uninstall --service-name "run-qa-api-python"
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

SERVICE_NAME="run-qa-api-python"
INSTALL_DIR="/opt/run-qa-api-python"
APP_PORT="9041"
JWT_SECRET=""
JWT_ISSUER="run-qa-api"
CORS_ORIGINS="*"
REGISTRATION_ENABLED="false"
RUN_USER="root"
NON_INTERACTIVE="false"
UNINSTALL="false"

usage() {
  cat <<EOF
Uso: sudo bash install-linux.sh [opções]

Opções:
  --port <porta>                Porta HTTP da API (padrão: 9041)
  --jwt-secret <segredo>        Segredo JWT (>= 32 bytes, compartilhado com os agentes)
  --jwt-issuer <issuer>         Issuer do JWT (padrão: run-qa-api)
  --cors-origins <origens>      Origens CORS permitidas (padrão: *)
  --registration-enabled <bool> Permite cadastro público após bootstrap (padrão: false)
  --service-name <nome>         Nome do serviço systemd (padrão: run-qa-api-python)
  --install-dir <diretorio>     Pasta de instalação (padrão: /opt/run-qa-api-python)
  --user <usuario>              Usuário Linux do serviço (padrão: root)
  --non-interactive             Não solicita confirmação interativa
  --uninstall                   Para, desabilita e remove o serviço systemd
  -h, --help                    Exibe esta ajuda
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) APP_PORT="$2"; shift 2 ;;
    --jwt-secret) JWT_SECRET="$2"; shift 2 ;;
    --jwt-issuer) JWT_ISSUER="$2"; shift 2 ;;
    --cors-origins) CORS_ORIGINS="$2"; shift 2 ;;
    --registration-enabled) REGISTRATION_ENABLED="$2"; shift 2 ;;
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
  echo "Serviço ${SERVICE_NAME} removido. (Pasta ${INSTALL_DIR} e banco SQLite mantidos.)"
  exit 0
fi

if [[ -f "${INSTALL_DIR}/environment" && -z "$JWT_SECRET" ]]; then
  JWT_SECRET=$(grep '^JWT_SECRET=' "${INSTALL_DIR}/environment" | cut -d'=' -f2- || true)
fi

if [[ "$NON_INTERACTIVE" != "true" ]]; then
  echo "============================================================"
  echo "  Instalador Linux — Run-QA Backend Python (FastAPI + SQLite)"
  echo "============================================================"

  read -r -p "Nome do serviço systemd [${SERVICE_NAME}]: " input_svc
  SERVICE_NAME="${input_svc:-$SERVICE_NAME}"

  read -r -p "Diretório de instalação [${INSTALL_DIR}]: " input_dir
  INSTALL_DIR="${input_dir:-$INSTALL_DIR}"

  read -r -p "Porta HTTP da API [${APP_PORT}]: " input_port
  APP_PORT="${input_port:-$APP_PORT}"

  if [[ -n "$JWT_SECRET" ]]; then
    read -r -p "JWT_SECRET (compartilhado com agentes) [manter atual]: " input_secret
    JWT_SECRET="${input_secret:-$JWT_SECRET}"
  else
    read -r -p "JWT_SECRET (compartilhado com agentes) [gerar aleatório se vazio]: " input_secret
    JWT_SECRET="${input_secret:-}"
  fi

  read -r -p "CORS allowed origins [${CORS_ORIGINS}]: " input_cors
  CORS_ORIGINS="${input_cors:-$CORS_ORIGINS}"

  read -r -p "Permitir cadastro público após bootstrap (true/false) [${REGISTRATION_ENABLED}]: " input_reg
  REGISTRATION_ENABLED="${input_reg:-$REGISTRATION_ENABLED}"

  read -r -p "Usuário Linux do serviço [${RUN_USER}]: " input_user
  RUN_USER="${input_user:-$RUN_USER}"
fi

if [[ -z "$JWT_SECRET" ]]; then
  JWT_SECRET=$(openssl rand -hex 32)
  echo "Aviso: JWT_SECRET gerado automaticamente: ${JWT_SECRET}"
  echo "       Use este mesmo segredo ao instalar os agentes."
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Erro: python3 não encontrado. Instale Python 3.10+ antes de continuar."
  exit 1
fi

if ! id -u "$RUN_USER" >/dev/null 2>&1; then
  echo "Erro: usuário Linux '${RUN_USER}' não existe."
  exit 1
fi

if [[ ! -d "${SCRIPT_DIR}/app" || ! -f "${SCRIPT_DIR}/requirements.txt" ]]; then
  echo "Erro: execute o instalador dentro da pasta backend-python (onde existem app/ e requirements.txt)."
  exit 1
fi

echo ""
echo "[1/5] Copiando arquivos para ${INSTALL_DIR}..."
mkdir -p "${INSTALL_DIR}/data"
rm -rf "${INSTALL_DIR}/app"
cp -r "${SCRIPT_DIR}/app" "${INSTALL_DIR}/app"
cp "${SCRIPT_DIR}/requirements.txt" "${INSTALL_DIR}/requirements.txt"

echo "[2/5] Preparando ambiente virtual Python (.venv)..."
if [[ ! -x "${INSTALL_DIR}/.venv/bin/python" ]]; then
  if ! python3 -m venv "${INSTALL_DIR}/.venv" 2>/dev/null; then
    if command -v apt-get >/dev/null 2>&1; then
      apt-get update -qq && apt-get install -y -qq python3-venv
      python3 -m venv "${INSTALL_DIR}/.venv"
    else
      echo "Erro: falha ao criar venv. Instale python3-venv na sua distribuição."
      exit 1
    fi
  fi
fi

echo "[3/5] Instalando dependências Python..."
"${INSTALL_DIR}/.venv/bin/pip" install --quiet --upgrade pip
"${INSTALL_DIR}/.venv/bin/pip" install --quiet -r "${INSTALL_DIR}/requirements.txt"

echo "[4/5] Gravando ambiente e serviço systemd (${SERVICE_NAME})..."
umask 077
cat > "${INSTALL_DIR}/environment" <<EOF
APP_PORT=${APP_PORT}
APP_DB_PATH=${INSTALL_DIR}/data/run_qa_db.sqlite
JWT_SECRET=${JWT_SECRET}
JWT_ISSUER=${JWT_ISSUER}
JWT_EXPIRATION=86400000
APP_CORS_ORIGINS=${CORS_ORIGINS}
APP_REGISTRATION_ENABLED=${REGISTRATION_ENABLED}
EOF
umask 022

chown -R "${RUN_USER}:${RUN_USER}" "${INSTALL_DIR}"
chmod 640 "${INSTALL_DIR}/environment"

cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Run-QA Backend API Python (${SERVICE_NAME})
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

# Libera porta no firewalld (Red Hat) se estiver ativo
if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
  firewall-cmd --permanent --add-port="${APP_PORT}/tcp" >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

echo "Aguardando resposta em http://127.0.0.1:${APP_PORT}/api/v1/public/version ..."
API_OK="false"
for _ in $(seq 1 15); do
  if RESP=$(curl -fsS "http://127.0.0.1:${APP_PORT}/api/v1/public/version" 2>/dev/null); then
    echo "OK: ${RESP}"
    API_OK="true"
    break
  fi
  sleep 1
done

if [[ "$API_OK" != "true" ]]; then
  echo "Aviso: a API não respondeu dentro de 15s. Últimos logs:"
  journalctl -u "${SERVICE_NAME}" -n 30 --no-pager || true
  exit 1
fi

echo ""
echo "============================================================"
echo "  Run-QA Backend Python instalado com sucesso!"
echo "  Serviço:  ${SERVICE_NAME} (systemd em background)"
echo "  Banco:    ${INSTALL_DIR}/data/run_qa_db.sqlite (SQLite)"
echo "  Versão:   http://<IP_DO_SERVIDOR>:${APP_PORT}/api/v1/public/version"
echo "  Swagger:  http://<IP_DO_SERVIDOR>:${APP_PORT}/docs"
echo ""
echo "  Comandos úteis:"
echo "    systemctl status ${SERVICE_NAME}"
echo "    journalctl -u ${SERVICE_NAME} -f"
echo "    systemctl restart ${SERVICE_NAME}"
echo "    sudo bash install-linux.sh --uninstall --service-name ${SERVICE_NAME}"
echo "============================================================"
