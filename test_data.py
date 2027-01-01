import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import storage
from stream import Aggregator,WIB

class DataTests(unittest.TestCase):
    def test_history(self):
        with tempfile.TemporaryDirectory() as t, patch.object(storage,'DB',Path(t)/'test.sqlite3'):
            b=dict(time=86400,open=100,high=110,low=80,close=100,volume=100)
            storage.save("CSV",{"TEST":[b,dict(b,time=172800)]})
            storage.save("CSV",{"TEST":[dict(b,close=105)]})
            storage.save("Yahoo",{"TEST":[b]})
            self.assertEqual(len(storage.inventory()),2)
            self.assertEqual(storage.history("CSV","TEST",1)["TEST"][0]["time"],172800)
            self.assertEqual(storage.history("CSV","TEST",2)["TEST"][0]["close"],105)
            self.assertEqual(storage.history("Yahoo","TEST",2)["TEST"][0]["close"],100)

    def test_rg_aggregation(self):
        a=Aggregator(0)
        trade=dict(id="20261230000000001",board="RG",code="BBCA",price=6000,lot=2,time="090001")
        a.ingest({"type":"trades","data":[trade,trade,dict(trade,board="NG",id="20261230000000002"),dict(trade,id="20261230000000003",price=6025)]})
        start=a.quotes["BBCA"]["time"]-1-WIB
        self.assertFalse(a.closed(start+59))
        row=a.closed(start+64)["BBCA"][0]
        self.assertEqual((row["open"],row["close"],row["volume"]),(6000,6025,400))
        self.assertFalse(a.closed(start+65))
