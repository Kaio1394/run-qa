# run-qa-api-python

Versão alternativa em **Python (FastAPI + SQLite em arquivo)** do backend principal `run-qa-api` — **sem Java, sem Docker e sem PostgreSQL**, 100% compatível com o frontend `run-qa-web` e com os agentes (Java e Python).

## Instalação no Linux (`install-linux.sh`)

Copie a pasta `backend-python/` para o servidor Linux (Ubuntu, Debian ou Red Hat) e execute:

```bash
# Modo interativo
sudo bash install-linux.sh

# Ou modo não-interativo
sudo bash install-linux.sh \
  --port 9041 \
  --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
  --non-interactive
```

## Execução local (Windows)

Execute `K:\spring-projects\run-qa\start-backend-python.bat` (sobe na porta `8091` usando SQLite em `backend-python\data\run_qa_db.sqlite`).

## Testes

```powershell
pytest -v
```
