# Run-QA — CI/CD, Pacotes Offline e Operação em Linux

---

## 1. Pipeline CI/CD (`.github/workflows/build-release.yml`)

A cada `git push` na branch `main`, o GitHub Actions:
1. Compila e testa o **Backend Java** (`backend/` com H2 em memória) → gera `run-qa-api.jar`.
2. Compila e testa o **Agente Java** (`api-agent/`) → gera `run-qa-agent.jar`.
3. Testa o **Backend Python** (`backend-python/test_backend.py`).
4. Testa o **Agente Python 3.6 stdlib** (`api-agent-python-stdlib/test_agent.py`).
5. Compila o **Frontend** (`frontend/`: `npm ci && npm run build`) → gera `dist/`.
6. Empacota e publica **5 arquivos `.zip` prontos para instalação offline** na Release `latest` (`https://github.com/Kaio1394/run-qa/releases/tag/latest`):

| Pacote ZIP | Conteúdo | Onde instalar |
|---|---|---|
| `run-qa-backend-java.zip` | `run-qa-api.jar` + `install-linux.sh` | Servidor Central (Java 17+) |
| `run-qa-frontend.zip` | `dist/` + `install-linux.sh` | Servidor Central (Nginx) |
| `run-qa-agent-python-py36.zip` | `agent.py` + `install-linux.sh` + `README.md` | Servidores Alvo (Python 3.6+, sem internet) |
| `run-qa-agent-java.zip` | `run-qa-agent.jar` + `install-linux.sh` | Servidores Alvo (alternativa em Java 17+) |
| `run-qa-backend-python.zip` | `server.py` + `install-linux.sh` + `README.md` | Servidor Central (alternativa Python 3.6+ SQLite) |

---

## 2. Instalação e Atualização Rápida no Linux (Offline)

### 2.1 Backend Java (`/opt/run-qa-api`, serviço `run-qa-api`)
- **Banco H2 persistido em**: `/opt/run-qa-api/data/run_qa_db.mv.db` (preservado nas atualizações!).
- **Atualização rápida** (substituindo apenas o JAR):
  ```bash
  unzip -o run-qa-backend-java.zip -d /tmp/upd-backend
  sudo systemctl stop run-qa-api
  sudo cp /tmp/upd-backend/run-qa-api.jar /opt/run-qa-api/run-qa-api.jar
  sudo systemctl start run-qa-api
  sudo systemctl status run-qa-api --no-pager
  ```

### 2.2 Frontend Nginx (`/opt/run-qa-frontend`, porta padrão `5191`)
```bash
unzip -o run-qa-frontend.zip -d /tmp/upd-frontend
sudo rm -rf /opt/run-qa-frontend/dist
sudo cp -r /tmp/upd-frontend/dist /opt/run-qa-frontend/dist
sudo systemctl reload nginx
```

### 2.3 Agente Python 3.6 Zero-Dependências (`/opt/run-qa-agent-py36`, serviço `run-qa-agent-py36`)
```bash
unzip -o run-qa-agent-python-py36.zip -d /tmp/upd-agent
sudo systemctl stop run-qa-agent-py36
sudo cp /tmp/upd-agent/agent.py /opt/run-qa-agent-py36/agent.py
sudo systemctl start run-qa-agent-py36
sudo systemctl status run-qa-agent-py36 --no-pager
```

---

## 3. Checklist de Troubleshooting

| Sintoma | Causa Provável / Solução |
|---|---|
| `401 Unauthorized` ao chamar o Agente | `JWT_SECRET` diferente entre o serviço do Backend e o serviço do Agente. Devem ser idênticos |
| TIBCO: `Nenhuma biblioteca TIBCO RV encontrada` | Aponte `tibrvLibPath` para a pasta `lib/` (ex.: `/opt/tibco/tibrv/8.5/lib` onde fica `libtibrv64.so`), e não `bin/` |
| Logs do Backend no Linux | `sudo journalctl -u run-qa-api -n 100 --no-pager` |
| Logs do Agente Python no Linux | `sudo journalctl -u run-qa-agent-py36 -n 100 --no-pager` |
| Backup dos dados (Backend Java H2) | Copiar `/opt/run-qa-api/data/run_qa_db.mv.db` com o serviço parado |
