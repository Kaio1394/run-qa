#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Self-tests for Run-QA Agent (Python 3.6+ Zero-Dependencies)."""

import base64
import hashlib
import hmac
import json
import os
import tempfile
import threading
import time
import unittest
from urllib import error as urllib_error
from urllib import request as urllib_request

import agent


def make_jwt(secret, issuer="run-qa-api", sub="user-1", username="admin", role="ADMIN", exp_offset=3600):
    def b64url(data):
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

    header = b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload = b64url(
        json.dumps(
            {
                "iss": issuer,
                "sub": sub,
                "username": username,
                "role": role,
                "exp": int(time.time()) + exp_offset,
            },
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = (header + "." + payload).encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return header + "." + payload + "." + b64url(sig)


class TestStdlibAgent(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.secret = "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04"
        agent.JWT_SECRET = cls.secret
        agent.JWT_ISSUER = "run-qa-api"

        cls.server = agent.ThreadingHTTPServer(("127.0.0.1", 0), agent.AgentRequestHandler)
        cls.port = cls.server.server_address[1]
        cls.base_url = "http://127.0.0.1:%d" % cls.port
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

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
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib_error.HTTPError as err:
            raw = err.read().decode("utf-8")
            return err.code, json.loads(raw) if raw else {}

    def test_public_health_and_version(self):
        code, data = self._req("GET", "/api/v1/public/health")
        self.assertEqual(code, 200)
        self.assertEqual(data["status"], "UP")
        self.assertEqual(data["service"], "run-qa-agent-py36")

        code_v, data_v = self._req("GET", "/api/v1/public/version")
        self.assertEqual(code_v, 200)
        self.assertEqual(data_v["name"], "run-qa-agent-py36")

        code_a, data_a = self._req("GET", "/actuator/health")
        self.assertEqual(code_a, 200)
        self.assertEqual(data_a["status"], "UP")

    def test_auth_rejects_missing_and_invalid_jwt(self):
        code, _ = self._req("GET", "/api/v1/scripts")
        self.assertEqual(code, 401)

        bad_token = make_jwt("wrong-secret-key-1234567890123456")
        code_bad, _ = self._req("GET", "/api/v1/scripts", token=bad_token)
        self.assertEqual(code_bad, 401)

        expired = make_jwt(self.secret, exp_offset=-60)
        code_exp, _ = self._req("GET", "/api/v1/scripts", token=expired)
        self.assertEqual(code_exp, 401)

    def test_async_script_execution(self):
        token = make_jwt(self.secret)
        code, created = self._req(
            "POST",
            "/api/v1/scripts/execute",
            body={"script": "echo hello-py36-agent"},
            token=token,
        )
        self.assertEqual(code, 202)
        exec_id = created["executionId"]
        self.assertTrue(exec_id)

        final = None
        for _ in range(40):
            code_g, status = self._req("GET", "/api/v1/scripts/" + exec_id, token=token)
            self.assertEqual(code_g, 200)
            if status["status"] in ("SUCCEEDED", "FAILED", "TIMED_OUT", "CANCELLED"):
                final = status
                break
            time.sleep(0.1)

        self.assertIsNotNone(final)
        self.assertEqual(final["status"], "SUCCEEDED")
        self.assertEqual(final["exitCode"], 0)
        self.assertIn("hello-py36-agent", final["stdout"])

    def test_file_actions(self):
        token = make_jwt(self.secret)
        with tempfile.TemporaryDirectory() as tmpdir:
            file_a = os.path.join(tmpdir, "a.txt")
            file_b = os.path.join(tmpdir, "b.txt")

            code, res = self._req(
                "POST",
                "/api/v1/files/action",
                body={"action": "WRITE", "path": file_a, "content": "linha-1"},
                token=token,
            )
            self.assertEqual(code, 200)
            self.assertTrue(res["success"])

            code, res = self._req(
                "POST",
                "/api/v1/files/action",
                body={"action": "READ", "path": file_a},
                token=token,
            )
            self.assertEqual(code, 200)
            self.assertEqual(res["content"], "linha-1")

            code, res = self._req(
                "POST",
                "/api/v1/files/action",
                body={"action": "COPY", "path": file_a, "destinationPath": file_b, "overwrite": True},
                token=token,
            )
            self.assertEqual(code, 200)

            code, res = self._req(
                "POST",
                "/api/v1/files/action",
                body={"action": "LIST_DIR", "path": tmpdir},
                token=token,
            )
            self.assertEqual(code, 200)
            self.assertIn("a.txt", res["entries"])
            self.assertIn("b.txt", res["entries"])

            code, res = self._req(
                "POST",
                "/api/v1/files/action",
                body={"action": "DELETE", "path": file_b},
                token=token,
            )
            self.assertEqual(code, 200)

            code, res = self._req(
                "POST",
                "/api/v1/files/action",
                body={"action": "EXISTS", "path": file_b},
                token=token,
            )
            self.assertEqual(code, 200)
            self.assertFalse(res["exists"])

    def test_tibco_send_dry_run_with_placeholders(self):
        token = make_jwt(self.secret)
        config_json = json.dumps({
            "tibcoConfig": {
                "daemon": "tibco.trade.daemon",
                "network": "tibco.indicator.network",
                "service": "tibco.indicator.service",
            },
            "messages": [
                {
                    "tags": [
                        {
                            "20000": {"type": "FIX", "value": "@MESSAGE@"},
                            "20001": {"type": "STRING", "value": "GPS_MOCK.@COUNT_MILLISECONDS@.@SEQ_NUM(counter_indicator)@"},
                            "20031": {"type": "LONG", "value": "@SEQ_NUM(counter_indicator)@"},
                            "20035": {"type": "STRING", "value": "@DATETIME@"},
                            "20040": {"type": "LONG", "value": "@COUNT_MILLISECONDS@"},
                        }
                    ]
                }
            ],
        })
        csv_content = (
            "subject;mensagem\n"
            "V2.GPS.IA.UMDF.TRADE.1;8=FIXT.1.1|52=@DATE@195514432|75=@DATE@\n"
            "V2.GPS.IA.UMDF.TRADE.2;8=FIXT.1.1|52=@DATE@195514433|75=@DATE@\n"
        )
        code, res = self._req(
            "POST",
            "/api/v1/tibco/send",
            body={
                "configJson": config_json,
                "csvContent": csv_content,
                "daemon": "tcp:10.0.0.1:7500",
                "baseDate": "20261221",
                "dryRun": True,
            },
            token=token,
        )
        self.assertEqual(code, 200)
        self.assertTrue(res["success"])
        self.assertTrue(res["dryRun"])
        self.assertEqual(res["sentCount"], 2)
        self.assertEqual(res["resolvedConfig"]["daemon"], "tcp:10.0.0.1:7500")
        first = res["preview"][0]
        second = res["preview"][1]
        self.assertEqual(first["subject"], "V2.GPS.IA.UMDF.TRADE.1")
        self.assertIn("52=20261221195514432", first["tags"]["20000"]["value"])
        self.assertEqual(first["tags"]["20031"]["value"], "1")
        self.assertTrue(first["tags"]["20001"]["value"].endswith(".1"))
        self.assertEqual(second["tags"]["20031"]["value"], "2")
        self.assertTrue(second["tags"]["20001"]["value"].endswith(".2"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
