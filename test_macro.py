from datetime import date
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import history
import macro
import storage


class MacroTest(unittest.TestCase):
    def test_rate_parser_uses_the_official_column_and_ignores_future_rows(self):
        html = """<table><tr><td>17 Januari 2027</td><td>66%</td></tr></table>
        <table><tr><th>No</th><th>Tanggal</th><th>BI-Rate</th></tr>
        <tr><td>1</td><td>16 Januari 2027</td><td>7,00 %</td></tr>
        <tr><td>2</td><td>16 Desember 2026</td><td>6,25 %</td></tr>
        <tr><td>3</td><td>18 November 2026</td><td>6,00 %</td></tr></table>"""
        row = macro.parse_bi("BI_RATE", html, date(2027, 1, 2))
        self.assertEqual((row["value"], row["previous"], row["date"]), (6.25, 6, "2026-12-16"))

    def test_official_reserves_use_billions_of_dollars(self):
        html = """<table><tr><td>Items</td><td>30 Oct 2026</td><td>30 Nov 2026</td></tr>
        <tr><td>Memorandum item: <b>Cadangan Devisa (konsep IRFCL)</b> dalam juta USD</td>
        <td>146.765</td><td>147.923</td></table>"""
        row = macro.parse_bi("RESERVES", html, date(2027, 1, 2))
        self.assertEqual((row["value"], row["previous"], row["period"]), (147.923, 146.765, "November 2026"))

    def test_limit_reuses_published_observations_and_local_ihsg(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(storage, "DB", Path(tmp) / "macro.sqlite3"):
            history.init()
            with storage.connection() as db:
                db.executemany("INSERT INTO daily_yahoo VALUES('IHSG',?,100,120,90,?,1000)",
                               [(1798502400, 100), (1798588800, 105)])
            with patch("macro.time.time", return_value=1798884000), \
                    patch("macro.load_market", return_value={}) as market, \
                    patch("macro.load_domestic", return_value={}) as domestic:
                report = macro.dashboard()
                self.assertEqual(report, macro.dashboard())
            market.assert_called_once()
            domestic.assert_called_once()
            self.assertEqual(report["market"][0]["observation"]["status"], "archive")
            self.assertAlmostEqual(report["market"][0]["change"], 5)
            self.assertEqual(report["market"][1]["observation"]["status"], "published")
            self.assertEqual(report["domestic"][0]["observation"]["value"], 6.25)

    def test_market_closes_keep_rate_changes_in_percentage_points(self):
        chart = {"meta": {"gmtoffset": -18000}, "timestamp": [1798666200, 1798752600, 1798839000],
                 "indicators": {"quote": [{"close": [5.06, 5.20, None]}]}}
        row = macro.yahoo_close(chart, 1798840000, "^TNX")
        result = macro.present(macro.MARKET, {}, {"US10Y": row})
        tnote = next(item for item in result if item["key"] == "US10Y")
        self.assertAlmostEqual(tnote["change"], .14)
        self.assertEqual(tnote["changeUnit"], "pp")
