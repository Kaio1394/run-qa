# Run-QA Backend — Python 3.6+ Zero-Dependências + SQLite (100% Offline)

Backend principal da plataforma **Run-QA** escrito **100% com a biblioteca padrão do Python 3.6+** (`http.server`, `sqlite3`, `hmac`, `hashlib`, `urllib.request`, `json`, `threading`).

- **Zero dependências externas**: não precisa de `pip`, `.venv`, `wheels/` ou acesso à internet.
- **Banco em arquivo SQLite embutido** (`./data/run_qa_db.sqlite`), sem Docker ou PostgreSQL.
- **Compatível com Red Hat Enterprise Linux 8 / CentOS 8 (Python 3.6.8+)**, RHEL 9, Ubuntu, Debian e Windows.
- **100% compatível** com o frontend Run-QA e com todos os agentes (`api-agent-python-stdlib`, `api-agent-python`, `api-agent`).

## Instalação no Linux (RHEL 8 / Offline)

Copie a pasta `backend-python` para o servidor (ex.: `/apps/backend-python`) e execute como `root`:

```bash
cd /apps/backend-python
bash install-linux.sh --port 8091 --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" --admin-user "admin" --admin-password "admin123" --non-interactive
```

> **Segurança:** o cadastro público de usuários fica **desativado** por padrão. Na primeira inicialização, o backend cria automaticamente o usuário `ADMIN` (`admin` / `admin123`, ou os valores informados em `--admin-user` e `--admin-password`), e novos usuários são criados somente por um administrador após o login.

### Comandos úteis do serviço

```bash
systemctl status run-qa-backend-python
journalctl -u run-qa-backend-python -f
systemctl restart run-qa-backend-python
```

### Desinstalação

```bash
bash install-linux.sh --uninstall
```

## Execução Local / Testes

```bash
# Rodar testes automatizados (sem dependências externas)
python3 test_backend.py

# Rodar manualmente
APP_PORT=8091 JWT_SECRET="33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" python3 server.py
```
