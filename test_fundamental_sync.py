import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import fundamental_archive as archive
import fundamental_sync as sync
import issuers
import storage
from fastapi import HTTPException


class FundamentalSyncTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        for setting in (
            patch.object(storage, "DB", self.folder/"market.sqlite3"),
            patch.dict("os.environ", {"LENS_FUNDAMENTAL_INBOX":str(self.folder/"inbox"),
                                      "LENS_LEGACY_FUNDAMENTAL_CSV":""}),
        ):
            setting.start()
            self.addCleanup(setting.stop)
        with storage.connection() as db:
            sync.init(db)
            issuers.latest(db)
            db.execute("INSERT INTO issuer_snapshots(stamp,source,digest,payload) VALUES (1,'CSV','test',?)",
                       (json.dumps({"AAAA":{"board":"Utama"}, "BBBB":{"board":"Utama"}}),))

    def test_yahoo_snapshot_is_preserved_and_not_added_to_publication_archive(self):
        with patch("research.annual", return_value=[{"end":"2024-12-31","currency":"IDR","NetIncome":5}]) as annual:
            sync.run_once()
            sync.run_once()
            self.assertEqual(annual.call_count,2)
        observed, payload = sync.snapshot("AAAA")
        sync.persist("AAAA",observed+5,[],"Laporan belum bisa dibaca")
        self.assertEqual(sync.snapshot("AAAA"),(observed,payload))
        self.assertEqual(archive.versions(),[])
        self.assertEqual(sync.status()["coverage"],2)

    def test_rate_limit_sets_backoff(self):
        with patch("research.annual",side_effect=HTTPException(429)) as annual:
            sync.run_once()
            sync.run_once()
            self.assertEqual(annual.call_count,1)
        state=sync.status()
        self.assertEqual(state["checked"],0)
        self.assertGreaterEqual(state["next_at"]-state["started"],7200)

    def test_inbox_imports_releases_once_and_never_modifies_export(self):
        path=sync.inbox()/"reports.csv"
        content=",".join(archive.COLUMNS)+"\nAAAA,2024-12-31,2025-02-01,IDR,10,100,https://example.invalid/report,https://example.invalid/date\n"
        path.write_text(content,encoding="utf-8")
        sync.sync_inbox()
        sync.sync_inbox()
        self.assertEqual(len(archive.versions()),1)
        self.assertEqual(sync.status()["files"][0]["added"],1)
        self.assertEqual(path.read_text("utf-8"),content)

    def test_job_history_records_only_claimed_runs_and_counts_errors(self):
        import job_history
        def annual(code, **kwargs):
            if code=="AAAA":
                return [{"end":"2024-12-31","currency":"IDR","NetIncome":5}]
            return []
        with patch("research.annual", side_effect=annual):
            sync.run_once("cron")
            sync.run_once("server")
        run, = job_history.entries()
        self.assertEqual((run["job"],run["source"],run["status"]),("fundamentals","cron","partial"))
        self.assertEqual((run["processed"],run["failed"],run["imported"]),(2,1,0))
        self.assertGreaterEqual(run["finished"],run["started"])
