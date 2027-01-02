from datetime import datetime
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import history
import monitoring
import storage


class MonitoringTests(unittest.TestCase):
    def test_next_run_rolls_from_friday_to_monday(self):
        friday = datetime(2027, 1, 8, 17, 30, tzinfo=monitoring.WIB_ZONE)
        self.assertEqual(history.next_auto_sync(friday, None), friday)
        self.assertEqual(
            history.next_auto_sync(friday, friday.date()),
            datetime(2027, 1, 11, 17, tzinfo=monitoring.WIB_ZONE),
        )

    def test_snapshot_uses_local_archive_without_contacting_provider(self):
        app = FastAPI()
        app.state.started_at = 0
        app.state.scheduler = type("Scheduler", (), {"done": lambda self: False})()
        app.include_router(monitoring.router)
        with tempfile.TemporaryDirectory() as directory, patch.object(
            storage, "DB", Path(directory) / "monitor.db"
        ):
            history.init()
            with storage.connection() as db:
                db.executemany(
                    "INSERT INTO daily_yahoo VALUES (?,?,?,?,?,?,?)",
                    [(code, session, 1, 1, 1, 1, 0) for code, session in
                     [("IHSG", 86400), ("AAAA", 86400), ("BBBB", 0)]],
                )
                db.execute("INSERT INTO daily_checks VALUES (?,?,?)", ("BBBB", 1, "HTTP 404"))
            with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 12345)) as client:
                result = client.get("/api/admin/monitoring")
                self.assertEqual(result.status_code, 200)
                data = result.json()
                self.assertTrue(data["database"]["ok"])
                self.assertEqual(data["archive"]["bars"], 2)
                self.assertEqual(data["archive"]["aligned"], 1)
                self.assertEqual(data["archive"]["errors"], {"HTTP 404": 1})
                with patch.dict("os.environ", {"LENS_PUBLIC_ORIGIN": "https://sahamlens.id"}):
                    self.assertEqual(client.get("/api/admin/monitoring").status_code, 403)
