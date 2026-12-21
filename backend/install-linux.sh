#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Run-QA Backend (run-qa-api) — Instalador Linux (systemd + banco H2 em arquivo)
# ==============================================================================
# Uso interativo:
#   sudo bash install-linux.sh
#
# Uso com parâmetros (banco H2 em arquivo — sem precisar instalar PostgreSQL/Docker):
#   sudo bash install-linux.sh \
#     --port 9041 \
#     --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
#     --non-interactive
#
# Desinstalar:
#   sudo bash install-linux.sh --uninstall --service-name "run-qa-api"
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

SERVICE_NAME="run-qa-api"
INSTALL_DIR="/opt/run-qa-api"
APP_PORT="9041"
DB_URL=""
DB_USER="sa"
DB_PASSWORD=""
JWT_SECRET=""
CORS_ORIGINS="*"
REGISTRATION_ENABLED="false"
ADMIN_USER="admin"
ADMIN_PASSWORD="admin123"
JVM_XMX="512m"
RUN_USER="root"
JAR_PATH=""
NON_INTERACTIVE="false"
UNINSTALL="false"

usage() {
  cat <<EOF
Uso: sudo bash install-linux.sh [opções]

Opções:
  --port <porta>                Porta HTTP da API (padrão: 9041)
  --jwt-secret <segredo>        Segredo JWT (>= 32 bytes, compartilhado com os agentes)
  --cors-origins <origens>      Origens CORS permitidas separadas por vírgula (padrão: *)
  --registration-enabled <bool> Permite cadastro público (padrão: false)
  --admin-user <usuario>        Usuário ADMIN inicial criado na instalação (padrão: admin)
  --admin-password <senha>      Senha do usuário ADMIN inicial (padrão: admin123)
  --db-url <jdbc-url>           Opcional: sobrescreve o banco padrão H2 em arquivo
  --db-user <usuario>           Usuário do banco (padrão H2: sa)
  --db-password <senha>         Senha do banco (padrão H2: vazio)
  --jar <caminho>               Caminho explícito do run-qa-api.jar (opcional)
  --xmx <memoria>               Memória máxima JVM (padrão: 512m)
  --service-name <nome>         Nome do serviço systemd (padrão: run-qa-api)
  --install-dir <diretorio>     Pasta de instalação (padrão: /opt/run-qa-api)
  --user <usuario>              Usuário Linux que executará o serviço (padrão: root)
  --non-interactive             Não solicita confirmação interativa
  --uninstall                   Para, desabilita e remove o serviço systemd
  -h, --help                    Exibe esta ajuda
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) APP_PORT="$2"; shift 2 ;;
    --db-url) DB_URL="$2"; shift 2 ;;
    --db-user) DB_USER="$2"; shift 2 ;;
    --db-password) DB_PASSWORD="$2"; shift 2 ;;
    --jwt-secret) JWT_SECRET="$2"; shift 2 ;;
    --cors-origins) CORS_ORIGINS="$2"; shift 2 ;;
    --registration-enabled) REGISTRATION_ENABLED="$2"; shift 2 ;;
    --admin-user) ADMIN_USER="$2"; shift 2 ;;
    --admin-password) ADMIN_PASSWORD="$2"; shift 2 ;;
    --jar) JAR_PATH="$2"; shift 2 ;;
    --xmx) JVM_XMX="$2"; shift 2 ;;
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
  echo "Serviço ${SERVICE_NAME} removido. (Pasta ${INSTALL_DIR} e dados H2 mantidos para segurança.)"
  exit 0
fi

# Carrega segredo existente se for uma atualização
if [[ -f "${INSTALL_DIR}/environment" && -z "$JWT_SECRET" ]]; then
  JWT_SECRET=$(grep '^JWT_SECRET=' "${INSTALL_DIR}/environment" | cut -d'=' -f2- || true)
fi

if [[ "$NON_INTERACTIVE" != "true" ]]; then
  echo "============================================================"
  echo "  Instalador Linux — Run-QA Backend (H2 em arquivo)"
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

  read -r -p "Usuário ADMIN inicial [${ADMIN_USER}]: " input_admin_user
  ADMIN_USER="${input_admin_user:-$ADMIN_USER}"

  read -r -p "Senha ADMIN inicial [${ADMIN_PASSWORD}]: " input_admin_pass
  ADMIN_PASSWORD="${input_admin_pass:-$ADMIN_PASSWORD}"

  read -r -p "Permitir cadastro público (true/false) [${REGISTRATION_ENABLED}]: " input_reg
  REGISTRATION_ENABLED="${input_reg:-$REGISTRATION_ENABLED}"

  read -r -p "Memória máxima JVM (-Xmx) [${JVM_XMX}]: " input_xmx
  JVM_XMX="${input_xmx:-$JVM_XMX}"

  read -r -p "Usuário Linux do serviço [${RUN_USER}]: " input_user
  RUN_USER="${input_user:-$RUN_USER}"
fi

# Banco padrão: H2 em arquivo dentro de ${INSTALL_DIR}/data/run_qa_db
if [[ -z "$DB_URL" ]]; then
  DB_URL="jdbc:h2:file:${INSTALL_DIR}/data/run_qa_db;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;AUTO_SERVER=TRUE"
fi

if [[ -z "$JWT_SECRET" ]]; then
  JWT_SECRET=$(openssl rand -hex 32)
  echo "Aviso: JWT_SECRET gerado automaticamente: ${JWT_SECRET}"
  echo "       Use este mesmo segredo ao instalar os agentes (run-qa-agent)."
fi

if ! command -v java >/dev/null 2>&1; then
  echo "Erro: Java não encontrado. Instale OpenJDK 17+ (ex.: apt install openjdk-17-jre ou dnf install java-17-openjdk)."
  exit 1
fi

if ! id -u "$RUN_USER" >/dev/null 2>&1; then
  echo "Erro: usuário Linux '${RUN_USER}' não existe."
  exit 1
fi

# Localiza ou compila o JAR
if [[ -z "$JAR_PATH" ]]; then
  if [[ -f "${SCRIPT_DIR}/run-qa-api.jar" ]]; then
    JAR_PATH="${SCRIPT_DIR}/run-qa-api.jar"
  elif [[ -f "${SCRIPT_DIR}/target/run-qa-api.jar" ]]; then
    JAR_PATH="${SCRIPT_DIR}/target/run-qa-api.jar"
  elif [[ -f "${SCRIPT_DIR}/mvnw" && -f "${SCRIPT_DIR}/pom.xml" ]]; then
    echo "[0/4] JAR não encontrado. Compilando com ./mvnw clean package -DskipTests..."
    chmod +x "${SCRIPT_DIR}/mvnw"
    (cd "${SCRIPT_DIR}" && ./mvnw -B clean package -DskipTests)
    JAR_PATH="${SCRIPT_DIR}/target/run-qa-api.jar"
  fi
fi

if [[ -z "$JAR_PATH" || ! -f "$JAR_PATH" ]]; then
  echo "Erro: arquivo run-qa-api.jar não encontrado. Informe via --jar ou coloque target/run-qa-api.jar junto ao script."
  exit 1
fi

JAVA_BIN="$(command -v java)"

echo ""
echo "[1/4] Instalando JAR em ${INSTALL_DIR}/${SERVICE_NAME}.jar..."
mkdir -p "${INSTALL_DIR}/data"
cp "${JAR_PATH}" "${INSTALL_DIR}/${SERVICE_NAME}.jar"

echo "[2/4] Gravando arquivo de ambiente (${INSTALL_DIR}/environment)..."
umask 077
cat > "${INSTALL_DIR}/environment" <<EOF
APP_PORT=${APP_PORT}
APP_DB_URL=${DB_URL}
APP_DB_USERNAME=${DB_USER}
APP_DB_PASSWORD=${DB_PASSWORD}
JWT_SECRET=${JWT_SECRET}
APP_CORS_ORIGINS=${CORS_ORIGINS}
APP_REGISTRATION_ENABLED=${REGISTRATION_ENABLED}
APP_ADMIN_USERNAME=${ADMIN_USER}
APP_ADMIN_PASSWORD=${ADMIN_PASSWORD}
EOF
umask 022

chown -R "${RUN_USER}:${RUN_USER}" "${INSTALL_DIR}"
chmod 640 "${INSTALL_DIR}/environment"

echo "[3/4] Criando serviço systemd (${SERVICE_NAME}.service)..."
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Run-QA Backend API (${SERVICE_NAME})
After=network.target

[Service]
Type=simple
User=${RUN_USER}
WorkingDirectory=${INSTALL_DIR}
EnvironmentFile=${INSTALL_DIR}/environment
ExecStart=${JAVA_BIN} -Duser.timezone=America/Sao_Paulo -Xmx${JVM_XMX} -jar ${INSTALL_DIR}/${SERVICE_NAME}.jar
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

echo "[4/4] Ativando e iniciando serviço em background..."
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}" >/dev/null
systemctl restart "${SERVICE_NAME}"

echo "Aguardando resposta em http://127.0.0.1:${APP_PORT}/api/v1/public/version ..."
API_OK="false"
for _ in $(seq 1 30); do
  if RESP=$(curl -fsS "http://127.0.0.1:${APP_PORT}/api/v1/public/version" 2>/dev/null); then
    echo "OK: ${RESP}"
    API_OK="true"
    break
  fi
  sleep 1
done

if [[ "$API_OK" != "true" ]]; then
  echo "Aviso: a API não respondeu dentro de 30s. Últimos logs:"
  journalctl -u "${SERVICE_NAME}" -n 35 --no-pager || true
  exit 1
fi

echo ""
echo "============================================================"
echo "  Run-QA Backend instalado com sucesso!"
echo "  Serviço:   ${SERVICE_NAME} (systemd em background)"
echo "  Banco H2:  ${INSTALL_DIR}/data/run_qa_db.mv.db"
echo "  Admin:     ${ADMIN_USER} (cadastro público desativado)"
echo "  Versão:    http://<IP_DO_SERVIDOR>:${APP_PORT}/api/v1/public/version"
echo "  Swagger:   http://<IP_DO_SERVIDOR>:${APP_PORT}/swagger-ui.html"
echo ""
echo "  Comandos úteis:"
echo "    systemctl status ${SERVICE_NAME}"
echo "    journalctl -u ${SERVICE_NAME} -f"
echo "    systemctl restart ${SERVICE_NAME}"
echo "    sudo bash install-linux.sh --uninstall --service-name ${SERVICE_NAME}"
echo "============================================================"
