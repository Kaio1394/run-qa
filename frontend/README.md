# run-qa-web

Frontend institucional do **Run-QA** em React + TypeScript + Vite (identidade visual `lksystem-sei-ui`).

## Instalação no Linux (`install-linux.sh`)

Compile localmente (`npm run build`) e copie `install-linux.sh` + a pasta `dist/` (ou o projeto inteiro) para o servidor Linux (Ubuntu, Debian ou Red Hat) e execute:

```bash
# Modo interativo (pergunta porta HTTP e URL do backend run-qa-api)
sudo bash install-linux.sh

# Ou modo não-interativo
sudo bash install-linux.sh \
  --port 5191 \
  --api-url "http://127.0.0.1:9041" \
  --non-interactive

# Para remover do Nginx
sudo bash install-linux.sh --uninstall --app-name "run-qa-web"
```

## Execução local

```powershell
npm install
npm run dev
```

Por padrão, o Vite faz proxy de `/api` para `http://localhost:8080`.

## Build de produção

```powershell
npm run build
```
