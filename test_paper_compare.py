import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import history
import paper_compare
import session_journal
import storage

DAY = 86400
START = paper_compare.START
SIGNAL = START - 2 * DAY
ENTRY = START + 3 * DAY
DATES = [SIGNAL, ENTRY, ENTRY + DAY, ENTRY + 2 * DAY, ENTRY + 3 * DAY, ENTRY + 4 * DAY]
COSTS = dict(buyFee=.0015, sellFee=.0025, slippage=.001)


class PaperComparisonTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        db = patch.object(storage, "DB", Path(directory.name) / "paper.sqlite3")
        db.start()
        self.addCleanup(db.stop)
        history.init()
        self.bars = [
            ("AAAA", ENTRY, 100, 113, 96, 110, 1000),
            ("AAAA", DATES[2], 97, 108, 96, 107, 1000),
            ("AAAA", DATES[3], 104, 109, 99, 100, 1000),
            ("AAAA", DATES[4], 100, 105, 94, 95, 1000),
            ("AAAA", DATES[5], 95, 97, 88, 90, 1000),
        ]

    def seed(self, published=SIGNAL, omit=None, atr=5):
        with storage.connection() as db:
            session_journal.init(db)
            plan = dict(picks=[dict(code="AAAA", price=100, atr=atr)], costs=COSTS)
            db.execute("INSERT INTO session_plans VALUES(?,?,?)", (SIGNAL, published, json.dumps(plan)))
            db.executemany("INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)",
                           [("IHSG", t, 100, 102, 98, 100, 1000) for t in DATES])
            db.executemany("INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)",
                           [("AAAA", SIGNAL - i * DAY, 100, 102, 98, 100, 1000) for i in range(15)])
            db.executemany("INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)",
                           [row for i, row in enumerate(self.bars) if i != omit])

    def read(self):
        with storage.connection() as db:
            return paper_compare.read(db)

    def test_compares_same_open_and_lots_tracks_daily_drawdown_and_resumes(self):
        self.seed(omit=2)
        self.assertEqual(paper_compare.update(ENTRY), 1)
        pending = self.read()["state"]["pending"]["positions"][0]
        self.assertNotIn("trailing", pending)
        self.assertGreater(pending["stop"], 100)
        self.assertEqual(paper_compare.update(DATES[-1]), 1)
        blocked = self.read()
        self.assertEqual(blocked["blocked"]["date"], DATES[3])
        self.assertEqual(blocked["state"]["pending"]["positions"][0]["trailing"]["price"], 97)
        with storage.connection() as db:
            db.execute("INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)", self.bars[2])
        self.assertEqual(paper_compare.update(DATES[-1]), 3)
        report = self.read()
        state = report["state"]
        closed, = state["closed"]
        self.assertIsNone(report["blocked"])
        self.assertEqual((closed["entry"], closed["lots"]), (100, pending["lots"]))
        self.assertEqual(closed["h5"]["price"], 90)
        self.assertEqual(state["trailing"]["exits"], state["fixed"]["exits"])
        shares = closed["lots"] * 100
        cost = 100 * shares * 1.001 * 1.0015
        expected = 100_000_000 - cost + 90 * shares * .999 * .9975
        peak = 100_000_000 - cost + 110 * shares * .999 * .9975
        self.assertAlmostEqual(state["fixed"]["equity"], expected)
        self.assertAlmostEqual(state["fixed"]["drawdown"], 100 * (expected / peak - 1))
        self.assertGreater(state["trailing"]["drawdown"], state["fixed"]["drawdown"])
        self.assertEqual(paper_compare.update(DATES[-1]), 0)
        self.assertEqual(self.read(), report)

    def test_signal_published_at_the_open_has_no_retroactive_trade(self):
        self.seed(published=ENTRY + 2 * 3600)
        self.assertEqual(paper_compare.update(DATES[-1]), 5)
        state = self.read()["state"]
        self.assertEqual((state["cashSessions"], state["started"], state["closed"]), (5, 0, []))

    def test_unverified_price_revision_holds_both_accounts_at_last_valid_session(self):
        self.seed()
        self.assertEqual(paper_compare.update(ENTRY), 1)
        with storage.connection() as db:
            db.execute("UPDATE daily_yahoo SET open=101 WHERE code='AAAA' AND session=?", (ENTRY,))
        self.assertEqual(paper_compare.update(DATES[-1]), 0)
        report = self.read()
        self.assertEqual(report["state"]["last"], ENTRY)
        self.assertIn("Harga acuan", report["blocked"]["reason"])

    def test_filtered_position_leaves_its_lot_budget_in_cash(self):
        self.seed(atr=20)
        with storage.connection() as db:
            db.execute("INSERT INTO yahoo_entry_actions VALUES(?,?,?,?)",
                       ("AAAA", SIGNAL, "dividends", SIGNAL + 36000))
        self.assertEqual(paper_compare.update(DATES[-1]), 5)
        report = self.read()["state"]
        gate = report["trailingFilter"]
        self.assertEqual(gate["offered"], 1)
        rejected, = gate["rejected"]
        self.assertEqual((rejected["atrPct"], rejected["action"]["kind"]), (20, "dividends"))
        self.assertEqual(gate["account"]["equity"], 100_000_000)
        self.assertEqual(gate["account"]["drawdown"], 0)
        self.assertLess(report["trailing"]["equity"], 100_000_000)
        self.assertLess(gate["baselineDrawdown"], 0)
        corporate = report["corporateComparison"]
        self.assertEqual((corporate["corporateRejected"], corporate["combinedRejected"]), (1, 1))
        self.assertEqual(corporate["account"]["equity"], 100_000_000)

    def test_corporate_lane_keeps_high_atr_stock_without_a_corporate_action(self):
        self.seed(atr=20)
        self.assertEqual(paper_compare.update(DATES[-1]), 5)
        state = self.read()["state"]
        corporate = state["corporateComparison"]
        self.assertEqual((corporate["offered"], corporate["corporateRejected"], corporate["combinedRejected"]),
                         (1, 0, 1))
        self.assertEqual(corporate["account"], state["trailing"])
        self.assertEqual(corporate["baseline"]["drawdown"], corporate["account"]["drawdown"])
        self.assertEqual(state["trailingFilter"]["account"]["equity"], 100_000_000)
        self.assertEqual(state["curve"][-1]["corporate"], state["trailing"]["equity"])

    def test_existing_positions_settle_before_three_way_comparison_begins(self):
        self.seed()
        self.assertEqual(paper_compare.update(ENTRY), 1)
        old = self.read()
        old["state"].pop("corporateComparison")
        old["state"]["pending"]["positions"][0].pop("passedCorporate")
        with storage.connection() as db:
            db.execute("UPDATE paper_exit_snapshot SET payload=?", (json.dumps(old),))
            next_session = DATES[-1] + DAY
            db.execute("INSERT INTO daily_yahoo VALUES('IHSG',?,100,101,99,100,10)", (next_session,))
        self.assertEqual(paper_compare.update(next_session), 5)
        state = self.read()["state"]
        comparison = state["corporateComparison"]
        self.assertEqual((comparison["since"], comparison["offered"]), (next_session, 0))
        self.assertEqual(comparison["account"]["equity"], state["trailing"]["equity"])
        self.assertEqual(comparison["account"]["exits"], 0)
        self.assertEqual(len(state["closed"]), 1)
