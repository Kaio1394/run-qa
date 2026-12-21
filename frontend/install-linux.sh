#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Run-QA Frontend (run-qa-web) — Instalador Linux (Nginx + Proxy /api)
# ==============================================================================
# Uso interativo:
#   sudo bash install-linux.sh
#
# Uso com parâmetros:
#   sudo bash install-linux.sh \
#     --port 5191 \
#     --api-url "http://127.0.0.1:9041" \
#     --non-interactive
#
# Desinstalar:
#   sudo bash install-linux.sh --uninstall --app-name "run-qa-web"
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

APP_NAME="run-qa-web"
WEB_ROOT="/var/www/run-qa-web"
WEB_PORT="5191"
API_URL="http://127.0.0.1:9041"
DIST_PATH=""
NON_INTERACTIVE="false"
UNINSTALL="false"

usage() {
  cat <<EOF
Uso: sudo bash install-linux.sh [opções]

Opções:
  --port <porta>            Porta HTTP do frontend no Nginx (padrão: 5191)
  --api-url <url-backend>   URL do backend run-qa-api para proxy /api (padrão: http://127.0.0.1:9041)
  --app-name <nome>         Nome da configuração Nginx (padrão: run-qa-web)
  --web-root <diretorio>    Pasta onde os arquivos estáticos ficarão (padrão: /var/www/run-qa-web)
  --dist <caminho>          Caminho explícito da pasta dist/ compilada (opcional)
  --non-interactive         Não solicita confirmação interativa
  --uninstall               Remove a configuração do Nginx e recarrega o serviço
  -h, --help                Exibe esta ajuda
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --port) WEB_PORT="$2"; shift 2 ;;
    --api-url) API_URL="$2"; shift 2 ;;
    --app-name) APP_NAME="$2"; shift 2 ;;
    --web-root) WEB_ROOT="$2"; shift 2 ;;
    --dist) DIST_PATH="$2"; shift 2 ;;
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

remove_nginx_conf() {
  rm -f "/etc/nginx/sites-enabled/${APP_NAME}"
  rm -f "/etc/nginx/sites-available/${APP_NAME}"
  rm -f "/etc/nginx/conf.d/${APP_NAME}.conf"
}

if [[ "$UNINSTALL" == "true" ]]; then
  echo "Removendo configuração Nginx de ${APP_NAME}..."
  remove_nginx_conf
  if command -v nginx >/dev/null 2>&1; then
    nginx -t && systemctl reload nginx || true
  fi
  echo "Frontend ${APP_NAME} removido do Nginx. (Pasta ${WEB_ROOT} mantida para segurança.)"
  exit 0
fi

if [[ "$NON_INTERACTIVE" != "true" ]]; then
  echo "============================================================"
  echo "  Instalador Linux — Run-QA Frontend (run-qa-web / Nginx)"
  echo "============================================================"

  read -r -p "Nome da aplicação no Nginx [${APP_NAME}]: " input_name
  APP_NAME="${input_name:-$APP_NAME}"

  read -r -p "Pasta dos arquivos estáticos [${WEB_ROOT}]: " input_root
  WEB_ROOT="${input_root:-$WEB_ROOT}"

  read -r -p "Porta HTTP do frontend [${WEB_PORT}]: " input_port
  WEB_PORT="${input_port:-$WEB_PORT}"

  read -r -p "URL do backend run-qa-api para proxy /api [${API_URL}]: " input_api
  API_URL="${input_api:-$API_URL}"
fi

# Remove barra final da URL da API
API_URL="${API_URL%/}"

# Localiza ou compila dist/
if [[ -z "$DIST_PATH" ]]; then
  if [[ -d "${SCRIPT_DIR}/dist" && -f "${SCRIPT_DIR}/dist/index.html" ]]; then
    DIST_PATH="${SCRIPT_DIR}/dist"
  elif [[ -f "${SCRIPT_DIR}/index.html" && -d "${SCRIPT_DIR}/assets" ]]; then
    DIST_PATH="${SCRIPT_DIR}"
  elif [[ -f "${SCRIPT_DIR}/package.json" ]]; then
    if ! command -v npm >/dev/null 2>&1; then
      echo "Erro: dist/ não encontrada e npm não está instalado. Compile localmente (npm run build) e copie dist/ + install-linux.sh."
      exit 1
    fi
    echo "[0/4] Pasta dist/ não encontrada. Compilando com npm install && npm run build..."
    (cd "${SCRIPT_DIR}" && npm install && npm run build)
    DIST_PATH="${SCRIPT_DIR}/dist"
  fi
fi

if [[ -z "$DIST_PATH" || ! -f "${DIST_PATH}/index.html" ]]; then
  echo "Erro: pasta dist/ (com index.html) não encontrada. Informe via --dist ou rode 'npm run build' antes."
  exit 1
fi

echo ""
echo "[1/4] Verificando Nginx..."
if ! command -v nginx >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1; then
    echo "Instalando nginx via apt-get..."
    apt-get update -qq && apt-get install -y -qq nginx
  elif command -v dnf >/dev/null 2>&1; then
    echo "Instalando nginx via dnf..."
    dnf install -y -q nginx
  elif command -v yum >/dev/null 2>&1; then
    echo "Instalando nginx via yum..."
    yum install -y -q nginx
  else
    echo "Erro: Nginx não encontrado. Instale o pacote 'nginx' manualmente."
    exit 1
  fi
fi

echo "[2/4] Copiando bundle estático para ${WEB_ROOT}..."
mkdir -p "${WEB_ROOT}"
rm -rf "${WEB_ROOT:?}"/*
cp -r "${DIST_PATH}/." "${WEB_ROOT}/"
chmod -R a+rX "${WEB_ROOT}"

# Ajusta contexto SELinux em Red Hat / RHEL / Rocky / Alma se disponível
if command -v restorecon >/dev/null 2>&1; then
  restorecon -Rv "${WEB_ROOT}" >/dev/null 2>&1 || true
fi

echo "[3/4] Configurando vhost Nginx na porta ${WEB_PORT} (proxy /api -> ${API_URL})..."
NGINX_CONF_CONTENT=$(cat <<EOF
server {
    listen ${WEB_PORT};
    listen [::]:${WEB_PORT};
    server_name _;

    root ${WEB_ROOT};
    index index.html;

    location = /version.json {
        add_header Cache-Control "no-store, no-cache, must-revalidate";
        try_files \$uri =404;
    }

    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files \$uri =404;
    }

    location /api/ {
        proxy_pass ${API_URL}/api/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_buffering off;
        proxy_read_timeout 300s;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF
)

if [[ -d "/etc/nginx/sites-available" && -d "/etc/nginx/sites-enabled" ]]; then
  echo "${NGINX_CONF_CONTENT}" > "/etc/nginx/sites-available/${APP_NAME}"
  ln -sf "/etc/nginx/sites-available/${APP_NAME}" "/etc/nginx/sites-enabled/${APP_NAME}"
else
  # Padrão Red Hat / RHEL / CentOS / Rocky / AlmaLinux
  echo "${NGINX_CONF_CONTENT}" > "/etc/nginx/conf.d/${APP_NAME}.conf"
fi

echo "[4/4] Validando e iniciando Nginx..."
nginx -t
systemctl enable nginx >/dev/null 2>&1 || true
systemctl restart nginx

# Libera porta no firewalld (Red Hat) se estiver ativo
if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
  firewall-cmd --permanent --add-port="${WEB_PORT}/tcp" >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

echo "Verificando http://127.0.0.1:${WEB_PORT}/version.json ..."
if RESP=$(curl -fsS "http://127.0.0.1:${WEB_PORT}/version.json" 2>/dev/null); then
  echo "OK: ${RESP}"
else
  echo "Aviso: Nginx iniciado, mas /version.json não respondeu (verifique SELinux ou firewall se estiver em RHEL)."
fi

echo ""
echo "============================================================"
echo "  Run-QA Frontend instalado com sucesso!"
echo "  URL:       http://<IP_DO_SERVIDOR>:${WEB_PORT}"
echo "  Arquivos:  ${WEB_ROOT}"
echo "  Proxy API: /api -> ${API_URL}/api/"
echo ""
echo "  Comandos úteis:"
echo "    systemctl status nginx"
echo "    sudo bash install-linux.sh --uninstall --app-name ${APP_NAME}"
echo "============================================================"
