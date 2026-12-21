#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Run-QA Agent Java (run-qa-agent) — Instalador Linux (systemd background service)
# ==============================================================================
# Uso interativo:
#   sudo bash install-linux.sh
#
# Uso com parâmetros (100% offline usando run-qa-agent.jar):
#   sudo bash install-linux.sh \
#     --port 9042 \
#     --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
#     --non-interactive
#
# Desinstalar:
#   sudo bash install-linux.sh --uninstall --service-name "run-qa-agent"
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

SERVICE_NAME="run-qa-agent"
INSTALL_DIR="/opt/run-qa-agent"
APP_PORT="9042"
JWT_SECRET=""
JWT_ISSUER="run-qa-api"
CORS_ORIGINS="*"
SCRIPT_SHELL="auto"
DEFAULT_TIMEOUT="300"
MAX_TIMEOUT="1800"
JVM_XMX="512m"
RUN_USER="root"
JAR_PATH=""
NON_INTERACTIVE="false"
UNINSTALL="false"

usage() {
  cat <<EOF
Uso: sudo bash install-linux.sh [opções]

Opções:
  --port <porta>            Porta HTTP do agente (padrão: 9042)
  --jwt-secret <segredo>    Mesmo JWT_SECRET do backend principal (run-qa-api)
  --jwt-issuer <issuer>     Issuer do JWT (padrão: run-qa-api)
  --cors-origins <origens>  Origens CORS permitidas (padrão: *)
  --shell <shell>           Shell padrão: auto, bash, sh (padrão: auto)
  --jar <caminho>           Caminho explícito do run-qa-agent.jar (opcional)
  --xmx <memoria>           Memória máxima JVM (padrão: 512m)
  --service-name <nome>     Nome do serviço systemd (padrão: run-qa-agent)
  --install-dir <diretorio> Pasta de instalação (padrão: /opt/run-qa-agent)
  --user <usuario>          Usuário Linux do serviço (padrão: root)
  --non-interactive         Não solicita confirmação interativa
  --uninstall               Para, desabilita e remove o serviço systemd
  -h, --help                Exibe esta ajuda
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) APP_PORT="$2"; shift 2 ;;
    --jwt-secret) JWT_SECRET="$2"; shift 2 ;;
    --jwt-issuer) JWT_ISSUER="$2"; shift 2 ;;
    --cors-origins) CORS_ORIGINS="$2"; shift 2 ;;
    --shell) SCRIPT_SHELL="$2"; shift 2 ;;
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
  echo "Serviço ${SERVICE_NAME} removido. (Pasta ${INSTALL_DIR} mantida para segurança.)"
  exit 0
fi

# Carrega segredo existente se for uma atualização
if [[ -f "${INSTALL_DIR}/environment" && -z "$JWT_SECRET" ]]; then
  JWT_SECRET=$(grep '^JWT_SECRET=' "${INSTALL_DIR}/environment" | cut -d'=' -f2- || true)
fi

if [[ "$NON_INTERACTIVE" != "true" ]]; then
  echo "============================================================"
  echo "  Instalador Linux — Run-QA Agent (Java / Spring Boot)"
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

  read -r -p "Memória máxima JVM (-Xmx) [${JVM_XMX}]: " input_xmx
  JVM_XMX="${input_xmx:-$JVM_XMX}"

  read -r -p "Usuário Linux do serviço [${RUN_USER}]: " input_user
  RUN_USER="${input_user:-$RUN_USER}"
fi

if [[ -z "$JWT_SECRET" ]]; then
  JWT_SECRET=$(openssl rand -hex 32)
  echo "Aviso: JWT_SECRET gerado automaticamente: ${JWT_SECRET}"
  echo "       Configure o mesmo JWT_SECRET no backend principal (run-qa-api)."
fi

if ! command -v java >/dev/null 2>&1; then
  echo "Erro: Java não encontrado. Instale OpenJDK 17+ antes de continuar."
  exit 1
fi

if ! id -u "$RUN_USER" >/dev/null 2>&1; then
  echo "Erro: usuário Linux '${RUN_USER}' não existe."
  exit 1
fi

# Localiza ou compila o JAR
if [[ -z "$JAR_PATH" ]]; then
  if [[ -f "${SCRIPT_DIR}/run-qa-agent.jar" ]]; then
    JAR_PATH="${SCRIPT_DIR}/run-qa-agent.jar"
  elif [[ -f "${SCRIPT_DIR}/target/run-qa-agent.jar" ]]; then
    JAR_PATH="${SCRIPT_DIR}/target/run-qa-agent.jar"
  elif [[ -f "${SCRIPT_DIR}/mvnw" && -f "${SCRIPT_DIR}/pom.xml" ]]; then
    echo "[0/4] JAR não encontrado. Compilando com ./mvnw clean package -DskipTests..."
    chmod +x "${SCRIPT_DIR}/mvnw"
    (cd "${SCRIPT_DIR}" && ./mvnw -B clean package -DskipTests)
    JAR_PATH="${SCRIPT_DIR}/target/run-qa-agent.jar"
  fi
fi

if [[ -z "$JAR_PATH" || ! -f "$JAR_PATH" ]]; then
  echo "Erro: arquivo run-qa-agent.jar não encontrado. Copie target/run-qa-agent.jar junto com este script ou informe --jar."
  exit 1
fi

JAVA_BIN="$(command -v java)"

echo ""
echo "[1/4] Instalando JAR em ${INSTALL_DIR}/${SERVICE_NAME}.jar..."
mkdir -p "${INSTALL_DIR}"
cp "${JAR_PATH}" "${INSTALL_DIR}/${SERVICE_NAME}.jar"

echo "[2/4] Gravando arquivo de ambiente (${INSTALL_DIR}/environment)..."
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
AGENT_SCRIPT_MAX_CONCURRENT_JOBS=4
AGENT_SCRIPT_HISTORY_LIMIT=100
EOF
umask 022

chown -R "${RUN_USER}:${RUN_USER}" "${INSTALL_DIR}"
chmod 640 "${INSTALL_DIR}/environment"

echo "[3/4] Criando serviço systemd (${SERVICE_NAME}.service)..."
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Run-QA Java Agent (${SERVICE_NAME})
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

# Libera porta no firewalld (Red Hat / RHEL) se estiver ativo
if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
  firewall-cmd --permanent --add-port="${APP_PORT}/tcp" >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

echo "Aguardando checkhealth em http://127.0.0.1:${APP_PORT}/api/v1/public/health ..."
HEALTH_OK="false"
for _ in $(seq 1 25); do
  if RESP=$(curl -fsS "http://127.0.0.1:${APP_PORT}/api/v1/public/health" 2>/dev/null); then
    echo "OK: ${RESP}"
    HEALTH_OK="true"
    break
  fi
  sleep 1
done

if [[ "$HEALTH_OK" != "true" ]]; then
  echo "Aviso: o agente não respondeu dentro de 25s. Últimos logs:"
  journalctl -u "${SERVICE_NAME}" -n 35 --no-pager || true
  exit 1
fi

echo ""
echo "============================================================"
echo "  Run-QA Agent (Java) instalado com sucesso!"
echo "  Serviço:   ${SERVICE_NAME} (systemd em background)"
echo "  Health:    http://<IP_DO_SERVIDOR>:${APP_PORT}/api/v1/public/health"
echo "  Swagger:   http://<IP_DO_SERVIDOR>:${APP_PORT}/swagger-ui.html"
echo ""
echo "  Comandos úteis:"
echo "    systemctl status ${SERVICE_NAME}"
echo "    journalctl -u ${SERVICE_NAME} -f"
echo "    systemctl restart ${SERVICE_NAME}"
echo "    sudo bash install-linux.sh --uninstall --service-name ${SERVICE_NAME}"
echo "============================================================"
