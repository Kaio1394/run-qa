#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Self-tests for Run-QA Backend (Python 3.6+ Zero-Dependencies + SQLite)."""

import json
import os
import tempfile
import threading
import unittest
from urllib import error as urllib_error
from urllib import request as urllib_request

import server


class TestStdlibBackend(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory(prefix="run_qa_backend_stdlib_test_")
        os.environ["APP_DB_PATH"] = os.path.join(cls._tmp.name, "test_run_qa.sqlite")
        os.environ["JWT_SECRET"] = "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04"
        os.environ["JWT_ISSUER"] = "run-qa-api"
        os.environ["APP_REGISTRATION_ENABLED"] = "false"

        server.init_db()
        cls.httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.BackendRequestHandler)
        cls.port = cls.httpd.server_address[1]
        cls.base_url = "http://127.0.0.1:%d" % cls.port
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls._tmp.cleanup()

    def _req(self, method, path, body=None, token=None):
        headers = {}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token is not None:
            headers["Authorization"] = "Bearer " + token
        req = urllib_request.Request(self.base_url + path, data=data, headers=headers, method=method)
        try:
            with urllib_request.urlopen(req, timeout=10) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, (json.loads(raw) if raw else None)
        except urllib_error.HTTPError as err:
            raw = err.read().decode("utf-8")
            return err.code, (json.loads(raw) if raw else None)

    def test_public_version_and_health(self):
        code, data = self._req("GET", "/api/v1/public/version")
        self.assertEqual(code, 200)
        self.assertEqual(data["name"], "run-qa-api-python")
        self.assertEqual(data["version"], "0.1.0")

        code_h, data_h = self._req("GET", "/actuator/health")
        self.assertEqual(code_h, 200)
        self.assertEqual(data_h["status"], "UP")

    def test_full_bootstrap_auth_users_agents_workflows_and_executions(self):
        # 1. Bootstrap status: public registration must be closed
        code, bs = self._req("GET", "/api/v1/auth/bootstrap-status")
        self.assertEqual(code, 200)
        self.assertFalse(bs["firstUserBootstrap"])
        self.assertFalse(bs["registrationOpen"])

        # 2. Public register must be blocked (403)
        code, _ = self._req(
            "POST",
            "/api/v1/auth/register",
            body={"username": "outsider", "password": "secret123"},
        )
        self.assertEqual(code, 403)

        # 3. Default seeded ADMIN can login
        code, admin_data = self._req(
            "POST",
            "/api/v1/auth/login",
            body={"username": "admin", "password": "admin123"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(admin_data["user"]["role"], "ADMIN")
        admin_token = admin_data["token"]

        # 4. /api/v1/me
        code, me = self._req("GET", "/api/v1/me", token=admin_token)
        self.assertEqual(code, 200)
        self.assertEqual(me["username"], "admin")

        # 5. Admin creates COMMON user
        code, cu = self._req(
            "POST",
            "/api/v1/users",
            body={"username": "tester_py", "password": "tester123", "role": "COMMON"},
            token=admin_token,
        )
        self.assertEqual(code, 201)
        self.assertEqual(cu["role"], "COMMON")

        # 6. COMMON login, self password change, & 403 on ADMIN-only routes
        code, login = self._req(
            "POST",
            "/api/v1/auth/login",
            body={"username": "tester_py", "password": "tester123"},
        )
        self.assertEqual(code, 200)
        common_token = login["token"]

        # Wrong currentPassword -> 400
        code, _ = self._req(
            "PUT",
            "/api/v1/me/password",
            body={"currentPassword": "wrongpass", "newPassword": "newpass123"},
            token=common_token,
        )
        self.assertEqual(code, 400)

        # Correct currentPassword -> 204 and can login with new password
        code, _ = self._req(
            "PUT",
            "/api/v1/me/password",
            body={"currentPassword": "tester123", "newPassword": "newpass123"},
            token=common_token,
        )
        self.assertEqual(code, 204)

        code, login2 = self._req(
            "POST",
            "/api/v1/auth/login",
            body={"username": "tester_py", "password": "newpass123"},
        )
        self.assertEqual(code, 200)
        common_token = login2["token"]

        code, _ = self._req("GET", "/api/v1/users", token=common_token)
        self.assertEqual(code, 403)
        code, _ = self._req(
            "POST",
            "/api/v1/agent-apis",
            body={"name": "Nope", "url": "http://localhost", "port": 9999},
            token=common_token,
        )
        self.assertEqual(code, 403)

        # 7. Admin creates Agent API, COMMON reads it
        code, ag = self._req(
            "POST",
            "/api/v1/agent-apis",
            body={"name": "Agente Local", "url": "http://127.0.0.1", "port": 9043},
            token=admin_token,
        )
        self.assertEqual(code, 201)
        agent_id = ag["id"]

        code, agents = self._req("GET", "/api/v1/agent-apis", token=common_token)
        self.assertEqual(code, 200)
        self.assertEqual(agents[0]["name"], "Agente Local")

        # 8. Workflow CRUD
        code, wf = self._req(
            "POST",
            "/api/v1/workflows",
            body={"name": "Fluxo Py", "nodesJson": '{"nodes":[],"edges":[],"variables":[]}'},
            token=admin_token,
        )
        self.assertEqual(code, 201)
        wf_id = wf["id"]
        self.assertEqual(wf["createdBy"], "admin")

        code, wf_upd = self._req(
            "PUT",
            "/api/v1/workflows",
            body={"id": wf_id, "name": "Fluxo Py Editado"},
            token=admin_token,
        )
        self.assertEqual(code, 200)
        self.assertEqual(wf_upd["name"], "Fluxo Py Editado")

        # 9. Executions audit: ADMIN runs, COMMON sees it with executedBy
        code, ex_start = self._req(
            "POST",
            "/api/v1/executions",
            body={"workflowId": wf_id, "workflowName": "Fluxo Py Editado"},
            token=admin_token,
        )
        self.assertEqual(code, 201)
        ex_id = ex_start["id"]
        self.assertEqual(ex_start["executedBy"], "admin")

        code, ex_fin = self._req(
            "PUT",
            "/api/v1/executions/%s/finish" % ex_id,
            body={"status": "SUCCEEDED", "consoleOutput": "OK", "durationMs": 55},
            token=admin_token,
        )
        self.assertEqual(code, 200)
        self.assertEqual(ex_fin["status"], "SUCCEEDED")

        code, all_ex = self._req("GET", "/api/v1/executions", token=common_token)
        self.assertEqual(code, 200)
        self.assertEqual(all_ex[0]["executedBy"], "admin")
        self.assertEqual(all_ex[0]["workflowName"], "Fluxo Py Editado")

        # 10. TIBCO Templates CRUD
        code, tpl = self._req(
            "POST",
            "/api/v1/tibco-templates",
            body={
                "name": "UMDF Trade",
                "description": "Template FIX UMDF",
                "configJson": '{"messages":[{"tags":[{"20000":{"type":"FIX","value":"@MESSAGE@"}}]}]}',
            },
            token=admin_token,
        )
        self.assertEqual(code, 201)
        tpl_id = tpl["id"]

        code, tpls = self._req("GET", "/api/v1/tibco-templates", token=common_token)
        self.assertEqual(code, 200)
        self.assertEqual(tpls[0]["name"], "UMDF Trade")

        code, tpl_upd = self._req(
            "PUT",
            "/api/v1/tibco-templates",
            body={"id": tpl_id, "name": "UMDF Trade v2"},
            token=admin_token,
        )
        self.assertEqual(code, 200)
        self.assertEqual(tpl_upd["name"], "UMDF Trade v2")

        # 10b. Script Cards (.sh) CRUD
        code, card = self._req(
            "POST",
            "/api/v1/script-cards",
            body={
                "name": "Start GPS",
                "category": "START",
                "description": "Sobe servico GPS",
                "agentId": agent_id,
                "scriptPath": "/apps/scripts/start_gps.sh",
                "arguments": "--env qaa",
                "timeoutSeconds": 90,
            },
            token=admin_token,
        )
        self.assertEqual(code, 201)
        card_id = card["id"]

        code, cards = self._req("GET", "/api/v1/script-cards", token=common_token)
        self.assertEqual(code, 200)
        self.assertEqual(len(cards), 1)
        self.assertEqual(cards[0]["scriptPath"], "/apps/scripts/start_gps.sh")

        code, card_upd = self._req(
            "PUT",
            "/api/v1/script-cards",
            body={"id": card_id, "name": "Start GPS v2", "category": "RESTART"},
            token=admin_token,
        )
        self.assertEqual(code, 200)
        self.assertEqual(card_upd["category"], "RESTART")

        code, _ = self._req("DELETE", "/api/v1/script-cards", body={"id": card_id}, token=admin_token)
        self.assertEqual(code, 204)

        code, _ = self._req("DELETE", "/api/v1/tibco-templates", body={"id": tpl_id}, token=admin_token)
        self.assertEqual(code, 204)

        # 11. Cleanup deletes
        code, _ = self._req("DELETE", "/api/v1/workflows", body={"id": wf_id}, token=admin_token)
        self.assertEqual(code, 204)
        code, _ = self._req("DELETE", "/api/v1/agent-apis", body={"id": agent_id}, token=admin_token)
        self.assertEqual(code, 204)


if __name__ == "__main__":
    unittest.main(verbosity=2)
