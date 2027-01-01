import unittest
from unittest.mock import patch
from fastapi import HTTPException
from feed import normalize, market, WIB


class FeedTests(unittest.IsolatedAsyncioTestCase):
    def test_complete_minutes_only(self):
        q = dict(open=[100]*4, close=[105]*4, low=[95]*4,
                 high=[110]*4, volume=[10,None,20,40])
        r = dict(timestamp=[60,120,180,240], indicators=dict(quote=[q]))
        self.assertEqual([b["time"] for b in normalize(r, 245)], [60+WIB,180+WIB])

    async def test_bad_symbol(self):
        with self.assertRaises(HTTPException):
            await market("BBCA,AAPL.JK")

    async def test_partial_failure(self):
        async def fake(code):
            return [dict(close=100)] if code == "BBCA" else "HTTP 429"
        with patch("feed.cached", fake):
            result = await market("BBCA,BBRI")
        self.assertEqual(list(result["stocks"]), ["BBCA"])
        self.assertEqual(result["errors"]["BBRI"], "HTTP 429")
        self.assertFalse(result["index"])

    async def test_daily_never_enters_intraday(self):
        async def fake(code):
            return dict(price=133, time=1000, reason="daily") if code=="ADHI" else "HTTP 404"
        with patch("feed.cached", fake):
            result=await market("ADHI,BTEL")
        self.assertEqual(result["stocks"], {})
        self.assertEqual(result["daily"]["ADHI"]["price"],133)
        self.assertEqual(result["errors"]["BTEL"],"HTTP 404")

    def test_archive_has_original_date(self):
        from feed import fetch
        daily = {"meta":{"regularMarketPrice":70,"regularMarketTime":12345},
                 "indicators":{"quote":[{}]}}
        with patch("feed.request_chart",side_effect=[{}, daily]):
            self.assertEqual(fetch("ETWA")["time"],12345+WIB)
