import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import history
import session_journal as journal
import storage

START = 1798588800
DAY = history.DAY


class JournalTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        db = patch.object(storage, "DB", Path(directory.name) / "journal.sqlite3")
        db.start()
        self.addCleanup(db.stop)
        history.init()

    def seed_market(self, published):
        # Gaps in the dates deliberately stand in for weekends and market holidays.
        starts = [START + DAY*i for i in [0, 5, 6, 7, 8, 9]]
        with storage.connection() as db:
            journal.init(db)
            db.execute("INSERT INTO session_plans VALUES(?,?,?)", (START,published,json.dumps(dict(
                picks=[dict(code="AAAA",price=100,atr=5)],
                costs=dict(buyFee=.0015,sellFee=.0025,slippage=.001)))))
            db.executemany("INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)",
                [(code, stamp, 100, 115, 95, 105 if code=="AAAA" and stamp!=START else 100, 1000)
                 for code in ("IHSG","AAAA") for stamp in starts])
        return starts

    def test_late_plan_cannot_produce_a_backfilled_return(self):
        stamps = self.seed_market(START+DAY*5+journal.OPEN-journal.WIB)
        with patch("session_journal.calculate") as compute:
            journal.settle(stamps[-1]+DAY)
            compute.assert_not_called()
        results = journal.plans()["plans"][0]["outcomes"]["AAAA"]
        self.assertEqual(set(results),{1,3,5})
        self.assertTrue(all(x["state"]=="late" for x in results.values()))

    def test_uses_market_sessions_and_freezes_resolved_horizons(self):
        stamps = self.seed_market(START+DAY)
        with storage.connection() as db:
            db.execute("DELETE FROM daily_yahoo WHERE code='AAAA' AND session=?",(stamps[2],))
        with patch("session_journal.calculate", wraps=journal.calculate) as compute:
            journal.settle(stamps[3]+DAY//2)
            jobs = compute.call_args.args[0]["jobs"]
            self.assertEqual([len(job["path"]) for job in jobs],[1,3])
            self.assertEqual(jobs[0]["path"][0]["time"],stamps[1])
            self.assertIsNone(jobs[1]["path"][1])
        outcomes = journal.plans()["plans"][0]["outcomes"]["AAAA"]
        self.assertEqual(outcomes[1]["state"],"done")
        self.assertEqual(outcomes[3]["state"],"missing")
        self.assertNotIn(5,outcomes)
        with storage.connection() as db:
            db.execute("INSERT INTO daily_yahoo VALUES('AAAA',?,100,115,95,105,1000)",(stamps[2],))
            db.execute("UPDATE daily_yahoo SET close=95 WHERE code='AAAA' AND session=?",(stamps[1],))
        journal.settle(stamps[-1]+DAY)
        updated = journal.plans()["plans"][0]["outcomes"]["AAAA"]
        self.assertEqual(updated[1],outcomes[1])
        self.assertEqual(updated[3]["state"],"done")
        self.assertEqual(updated[5]["state"],"done")

    def test_radar_refresh_preserves_the_original_plan(self):
        stamps = self.seed_market(START)
        source = {"index":[[stamps[-1],100,101,99,100,5]],"series":{}}
        calculated = dict(base={"date":"2027-01-08"},eligible=4,scope=4,radar=[])
        with patch("session_journal.issuers.latest", return_value=(None,None,None,{"AAAA":{}})), \
             patch("session_journal.history.lab_snapshot") as archive, \
             patch("session_journal.calculate", side_effect=lambda _:{**calculated}):
            archive.return_value.body = json.dumps(source).encode()
            self.assertEqual(journal.publish(stamps[-1]+DAY),(1,1))
            with storage.connection() as db:
                db.execute("DELETE FROM session_radar")
            self.assertEqual(journal.publish(stamps[-1]+DAY),(0,1))
        self.assertEqual(journal.daily_radar()["radar"]["base"],calculated["base"])
        self.assertEqual(len(journal.plans()["plans"]),2)
