import tempfile
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app

client = TestClient(app)


def make_token(secret: str | None = None, issuer: str | None = None, username: str = "qa_admin", role: str = "ADMIN") -> str:
    cfg = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "iss": issuer or cfg.jwt_issuer,
        "sub": str(uuid.uuid4()),
        "username": username,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=5)).timestamp()),
    }
    return jwt.encode(payload, secret or cfg.jwt_secret, algorithm="HS256")


def test_public_health_and_version():
    res = client.get("/api/v1/public/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "UP"
    assert body["service"] == "run-qa-agent-python"

    ver = client.get("/api/v1/public/version")
    assert ver.status_code == 200
    assert ver.json()["version"] == "0.1.0"


def test_rejects_missing_or_invalid_jwt():
    res = client.post("/api/v1/scripts/execute", json={"script": "echo hi"})
    assert res.status_code == 401

    bad_token = make_token(secret="wrong-secret-key-must-be-at-least-32-bytes-long-999")
    res2 = client.post(
        "/api/v1/scripts/execute",
        headers={"Authorization": f"Bearer {bad_token}"},
        json={"script": "echo hi"},
    )
    assert res2.status_code == 401


def test_async_script_execution_with_shared_jwt():
    token = make_token()
    res = client.post(
        "/api/v1/scripts/execute",
        headers={"Authorization": f"Bearer {token}"},
        json={"script": "echo PYTHON_AGENT_OK", "timeoutSeconds": 15},
    )
    assert res.status_code == 202
    accepted = res.json()
    exec_id = accepted["executionId"]
    assert accepted["requestedBy"] == "qa_admin"

    final = None
    for _ in range(30):
        poll = client.get(
            f"/api/v1/scripts/{exec_id}",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert poll.status_code == 200
        final = poll.json()
        if final["status"] in {"SUCCEEDED", "FAILED", "TIMED_OUT", "CANCELLED"}:
            break
        time.sleep(0.2)

    assert final is not None
    assert final["status"] == "SUCCEEDED"
    assert final["exitCode"] == 0
    assert "PYTHON_AGENT_OK" in final["stdout"]


def test_cross_platform_file_actions():
    token = make_token()
    headers = {"Authorization": f"Bearer {token}"}
    with tempfile.TemporaryDirectory(prefix="run_qa_py_test_") as tmp:
        file_a = Path(tmp) / "a.txt"
        file_b = Path(tmp) / "b.txt"

        r_write = client.post(
            "/api/v1/files/action",
            headers=headers,
            json={"action": "WRITE", "path": str(file_a), "content": "Hello Python Agent"},
        )
        assert r_write.status_code == 200
        assert r_write.json()["success"] is True

        r_read = client.post(
            "/api/v1/files/action",
            headers=headers,
            json={"action": "READ", "path": str(file_a)},
        )
        assert r_read.status_code == 200
        assert r_read.json()["content"] == "Hello Python Agent"

        r_copy = client.post(
            "/api/v1/files/action",
            headers=headers,
            json={"action": "COPY", "path": str(file_a), "destinationPath": str(file_b)},
        )
        assert r_copy.status_code == 200

        r_list = client.post(
            "/api/v1/files/action",
            headers=headers,
            json={"action": "LIST_DIR", "path": tmp},
        )
        assert r_list.status_code == 200
        assert sorted(r_list.json()["entries"]) == ["a.txt", "b.txt"]

        r_del = client.post(
            "/api/v1/files/action",
            headers=headers,
            json={"action": "DELETE", "path": str(file_b)},
        )
        assert r_del.status_code == 200
        assert r_del.json()["exists"] is False
