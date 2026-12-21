import os
import tempfile
from pathlib import Path

# Use an isolated temporary SQLite database for tests
_tmp_dir = tempfile.TemporaryDirectory(prefix="run_qa_backend_py_test_")
os.environ["APP_DB_PATH"] = str(Path(_tmp_dir.name) / "test_run_qa.sqlite")
os.environ["JWT_SECRET"] = "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04"
os.environ["APP_REGISTRATION_ENABLED"] = "false"

from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app

init_db()
client = TestClient(app)


def test_public_version_and_health():
    res = client.get("/api/v1/public/version")
    assert res.status_code == 200
    assert res.json()["name"] == "run-qa-api-python"
    assert res.json()["version"] == "0.1.0"

    h = client.get("/actuator/health")
    assert h.status_code == 200
    assert h.json()["status"] == "UP"


def test_full_bootstrap_auth_users_agents_workflows_and_executions():
    # 1. Bootstrap status (empty DB)
    bs = client.get("/api/v1/auth/bootstrap-status")
    assert bs.status_code == 200
    assert bs.json()["firstUserBootstrap"] is True
    assert bs.json()["registrationOpen"] is True

    # 2. First register becomes ADMIN
    reg = client.post(
        "/api/v1/auth/register",
        json={"username": "admin_py", "password": "secret123", "fullName": "Admin Python"},
    )
    assert reg.status_code == 201
    admin_data = reg.json()
    assert admin_data["user"]["role"] == "ADMIN"
    admin_headers = {"Authorization": f"Bearer {admin_data['token']}"}

    # 3. Second public register must be blocked (403)
    reg2 = client.post(
        "/api/v1/auth/register",
        json={"username": "outsider", "password": "secret123"},
    )
    assert reg2.status_code == 403

    # 4. /api/v1/me
    me = client.get("/api/v1/me", headers=admin_headers)
    assert me.status_code == 200
    assert me.json()["username"] == "admin_py"

    # 5. Admin creates COMMON user
    cu = client.post(
        "/api/v1/users",
        headers=admin_headers,
        json={"username": "tester_py", "password": "tester123", "role": "COMMON"},
    )
    assert cu.status_code == 201
    assert cu.json()["role"] == "COMMON"

    # 6. COMMON login & 403 on /api/v1/users
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "tester_py", "password": "tester123"},
    )
    assert login.status_code == 200
    common_headers = {"Authorization": f"Bearer {login.json()['token']}"}

    assert client.get("/api/v1/users", headers=common_headers).status_code == 403
    assert (
        client.post(
            "/api/v1/agent-apis",
            headers=common_headers,
            json={"name": "Nope", "url": "http://localhost", "port": 9999},
        ).status_code
        == 403
    )

    # 7. Admin creates Agent API, COMMON reads it
    ag = client.post(
        "/api/v1/agent-apis",
        headers=admin_headers,
        json={"name": "Agente Local", "url": "http://127.0.0.1", "port": 8093},
    )
    assert ag.status_code == 201
    agent_id = ag.json()["id"]

    agents = client.get("/api/v1/agent-apis", headers=common_headers)
    assert agents.status_code == 200
    assert agents.json()[0]["name"] == "Agente Local"

    # 8. Workflow CRUD
    wf = client.post(
        "/api/v1/workflows",
        headers=admin_headers,
        json={"name": "Fluxo Py", "nodesJson": '{"nodes":[],"edges":[],"variables":[]}'},
    )
    assert wf.status_code == 201
    wf_id = wf.json()["id"]
    assert wf.json()["createdBy"] == "admin_py"

    wf_upd = client.put(
        "/api/v1/workflows",
        headers=admin_headers,
        json={"id": wf_id, "name": "Fluxo Py Editado"},
    )
    assert wf_upd.status_code == 200
    assert wf_upd.json()["name"] == "Fluxo Py Editado"

    # 9. Executions audit: ADMIN runs, COMMON sees it with executedBy
    ex_start = client.post(
        "/api/v1/executions",
        headers=admin_headers,
        json={"workflowId": wf_id, "workflowName": "Fluxo Py Editado"},
    )
    assert ex_start.status_code == 201
    ex_id = ex_start.json()["id"]
    assert ex_start.json()["executedBy"] == "admin_py"

    ex_fin = client.put(
        f"/api/v1/executions/{ex_id}/finish",
        headers=admin_headers,
        json={"status": "SUCCEEDED", "consoleOutput": "OK", "durationMs": 55},
    )
    assert ex_fin.status_code == 200
    assert ex_fin.json()["status"] == "SUCCEEDED"

    all_ex = client.get("/api/v1/executions", headers=common_headers)
    assert all_ex.status_code == 200
    assert all_ex.json()[0]["executedBy"] == "admin_py"
    assert all_ex.json()[0]["workflowName"] == "Fluxo Py Editado"

    # 10. Cleanup deletes
    assert client.request("DELETE", "/api/v1/workflows", headers=admin_headers, json={"id": wf_id}).status_code == 204
    assert client.request("DELETE", "/api/v1/agent-apis", headers=admin_headers, json={"id": agent_id}).status_code == 204
