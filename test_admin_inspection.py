import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

import activity
import data_audit
import issuers
import monitoring
import storage
import virtual


class AdminInspectionTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        db_path = patch.object(storage, "DB", Path(directory.name) / "market.sqlite3")
        db_path.start()
        self.addCleanup(db_path.stop)
        virtual.init()

    def test_activity_requires_fresh_authorized_session_and_preserves_login(self):
        with storage.connection() as db:
            db.execute("INSERT INTO virtual_user(id,name,token,expires) VALUES(1,'test-local','token',1000)")
            self.assertIsNone(activity.snapshot(db, 100)["last_login"])
            activity.record(db, 100, login=True)
            activity.record(db, 130)
            self.assertEqual(activity.snapshot(db, 150)["last_seen"], 100)
            activity.record(db, 170)
            info = activity.snapshot(db, 171)
            self.assertEqual((info["last_login"], info["last_seen"], info["online"]), (100,170,True))
            self.assertFalse(activity.snapshot(db, 471)["online"])
            db.execute("UPDATE virtual_user SET token=NULL")
            self.assertFalse(activity.snapshot(db, 171)["online"])

    def test_audit_finds_gaps_and_does_not_count_sessions_before_first_bar(self):
        with storage.connection() as db:
            issuers.latest(db)
            master = {code: {"board": board} for code, board in
                [("AAAA","Utama"),("BBBB","Utama"),("CCCC","Utama"),("DDDD","Pemantauan Khusus")]}
            db.execute("INSERT INTO issuer_snapshots(stamp,source,digest,payload) VALUES(1,'CSV','test',?)", (json.dumps(master),))
            for code in ("IHSG","AAAA","BBBB","DDDD"):
                db.executemany("INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)", [
                    (code, 86400*i, 10, 12, 9, 11, 1000) for i in range(1,22)
                    if code != "BBBB" or (i >= 3 and i != 7)
                ])
            db.execute("UPDATE daily_yahoo SET high=1 WHERE code='BBBB' AND session=86400*8")
            db.execute("INSERT INTO action_checks VALUES('AAAA',86400,86400*21,1,'','[]')")
            rows = {r["code"]:r for r in data_audit.inspect(db)["rows"]}
        self.assertTrue(rows["AAAA"]["scanner_data"])
        self.assertTrue(rows["AAAA"]["verified"])
        self.assertEqual((rows["BBBB"]["count"],rows["BBBB"]["missing"],rows["BBBB"]["invalid"]), (18,1,1))
        self.assertIsNone(rows["CCCC"]["last"])
        self.assertFalse(rows["DDDD"]["scanner_data"])

    def test_admin_activity_and_audit_are_loopback_only(self):
        app = FastAPI()
        app.include_router(monitoring.router)
        with TestClient(app, base_url="http://localhost", client=("127.0.0.1",12345)) as client:
            for path in ("/activity", "/audit"):
                url = "/api/admin" + path
                self.assertEqual(client.get(url).status_code, 200)
                self.assertEqual(client.get(url, headers={"sec-fetch-site":"cross-site"}).status_code, 403)
                with patch.dict("os.environ", {"LENS_PUBLIC_ORIGIN":"https://sahamlens.id"}):
                    self.assertEqual(client.get(url).status_code, 403)

    def test_login_preserves_history_and_logout_ends_presence(self):
        app = FastAPI()
        app.include_router(virtual.router)
        app.include_router(monitoring.router)
        password = "test-only-password"
        salt = b"integration-test"
        with storage.connection() as db:
            db.execute("INSERT INTO virtual_user(id,name,salt,digest,failed,cooldown) VALUES(1,?,?,?,0,0)",
                       ("local-admin-test",salt,virtual.derive(password,salt)))
        headers = {"X-SahamLens":"virtual","Origin":"http://localhost"}
        with TestClient(app, base_url="http://localhost", client=("127.0.0.1",12345)) as client:
            self.assertFalse(client.get("/api/virtual/presence",headers=headers).json()["authenticated"])
            self.assertEqual(client.post("/api/virtual/login", headers=headers,
                json={"name":"local-admin-test","password":password}).status_code, 200)
            self.assertTrue(client.get("/api/virtual/presence",headers=headers).json()["authenticated"])
            row = client.get("/api/admin/activity").json()["rows"][0]
            self.assertTrue(row["online"])
            self.assertEqual(row["last_login"],row["last_seen"])
            self.assertEqual(client.post("/api/virtual/logout",headers=headers,json={}).status_code, 200)
            result = client.get("/api/admin/activity").json()["rows"][0]
            self.assertFalse(result["online"])
            self.assertEqual(result["last_login"],row["last_login"])

    def test_fundamental_audit_uses_terminal_master_and_real_archive_session(self):
        app = FastAPI()
        app.include_router(monitoring.router)
        with storage.connection() as db:
            issuers.latest(db)
            db.execute("INSERT INTO issuer_snapshots(stamp,source,digest,payload) VALUES(1,'CSV','test',?)",
                       (json.dumps({"AAAA":{"name":"Emiten uji","board":"Utama"}}),))
            db.execute("INSERT INTO daily_yahoo VALUES('IHSG',86400,10,10,10,10,0)")
        payload = [{"end":"1969-12-31","currency":"IDR","NetIncome":1000}]
        with TestClient(app, base_url="http://localhost", client=("127.0.0.1",12345)) as client:
            with patch("research.annual", return_value=payload) as annual:
                url = "/api/admin/fundamentals/"
                self.assertEqual(client.get(url+"BBBB").status_code, 404)
                self.assertEqual(client.get(url+"AAAA", headers={"sec-fetch-site":"cross-site"}).status_code, 403)
                annual.assert_not_called()
                data = client.get(url+"AAAA").json()
                self.assertEqual(data["annual"], payload)
                self.assertEqual(data["date"], "1970-01-02")
                annual.assert_called_once_with("AAAA", strict=True)

    def test_dated_archive_rejects_conflicts_atomically_and_keeps_revisions(self):
        import fundamental_archive as archive
        with storage.connection() as db:
            issuers.latest(db)
            db.execute("INSERT INTO issuer_snapshots(stamp,source,digest,payload) VALUES(1,'CSV','test',?)",
                       (json.dumps({"AAAA":{"name":"Test","board":"Utama"}}),))
        row=("AAAA","2023-12-31","2024-03-01","IDR",10,100,"https://example.invalid/a","https://example.invalid/b")
        revision=row[:2]+("2025-03-01",)+row[3:4]+(20,)+row[5:]
        conflict=row[:4]+(11,)+row[5:]
        self.assertEqual(archive.store(archive.validate([row]))["added"],1)
        self.assertEqual(archive.store(archive.validate([row]))["duplicates"],1)
        with self.assertRaises(ValueError):
            archive.store(archive.validate([revision,conflict]))
        self.assertEqual(len(archive.versions()),1)
        self.assertEqual(archive.store(archive.validate([revision]))["added"],1)
        self.assertEqual([r["net_income"] for r in archive.versions()], [20,10])
        with self.assertRaises(ValueError):
            archive.validate([row[:2]+("2023-12-31",)+row[3:]])
