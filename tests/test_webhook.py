import json
import unittest
from fastapi.testclient import TestClient
import sys
import os

# Add directory to sys path for imports
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app

class TestWebhookGateway(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_health_check(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "healthy"})

    def test_api_status(self):
        response = self.client.get("/api/status")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("webhook_gateway", data)
        self.assertIn("core_engine", data)
        self.assertIn("canvas_compiler", data)
        self.assertIn("secure_sandbox", data)

    def test_playground_analyze(self):
        payload = {
            "code": "def hello():\n    eval('1+1')",
            "filename": "hello.py"
        }
        response = self.client.post("/api/playground/analyze", json=payload)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("analysis", data)
        self.assertIn("canvas_json", data)
        
        # Verify compiled canvas holds three cards (parent, security, performance)
        nodes = data["canvas_json"]["nodes"]
        self.assertEqual(len(nodes), 3)
        self.assertTrue(any(n["id"].startswith("parent_") for n in nodes))
        self.assertTrue(any(n["id"].startswith("security_") for n in nodes))

    def test_simulate_pr_event(self):
        # Fetch initial logs
        initial_logs_res = self.client.get("/api/logs")
        initial_count = len(initial_logs_res.json())

        # Simulate PR event
        sim_res = self.client.post("/api/simulate-pr")
        self.assertEqual(sim_res.status_code, 200)
        self.assertEqual(sim_res.json()["status"], "Simulated PR webhook triggered.")

        # Wait briefly for background task and fetch logs
        # Since background tasks in TestClient are executed synchronously on endpoint exit,
        # logs should be updated immediately
        logs_res = self.client.get("/api/logs")
        logs = logs_res.json()
        self.assertEqual(len(logs), initial_count + 1)
        self.assertEqual(logs[0]["title"], f"Feature refinement trigger #{initial_count + 1}")
        self.assertIn("src/app.py", logs[0]["files_analyzed"])

if __name__ == "__main__":
    unittest.main()
