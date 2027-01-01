import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
from http.cookies import SimpleCookie
from uuid import uuid4
from fastapi import Response,HTTPException
import storage,virtual as v,execution as ex

T=1798588800
D=86400
class ExecutionTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for p in [patch.object(storage,"DB",Path(tmp.name)/"account.db"),patch.object(ex.time,"time",return_value=T+40000)]:
            p.start()
            self.addCleanup(p.stop)
        v.init()
        # Existing v0.19 local account, without an email.
        salt=v.secrets.token_bytes(16)
        digest=v.hashlib.scrypt(b"legacy-test-only",salt=salt,n=32768,r=8,p=1,maxmem=67108864)
        with storage.connection() as db:
            db.execute("INSERT INTO virtual_user VALUES(1,'local',?,?,NULL,0,0,0,?)",(salt,digest,v.START))
        self.add(0,1000,1010,990,1000)
        resp=Response()
        v.login(v.Login(name="local",password="legacy-test-only"),resp)
        self.req=SimpleNamespace(cookies={v.COOKIE:SimpleCookie(resp.headers["set-cookie"])[v.COOKIE].value})
        self.key=v.recovery(self.req)["recovery"]
    def add(self,i,o,h,l,c):
        with storage.connection() as db:
            for code in ["BBCA","IHSG"]:
                db.execute("INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)",(code,T+D*i,o,h,l,c,100000))
            ex.settle(db,T+D*i)
    def send(self,**opts):
        o=v.Order(**{**dict(code="BBCA",lots=1,side="Beli",price=1000,session=T,nonce=str(uuid4())),**opts})
        return v.order(o,self.req)
    def state(self):
        return v.account(self.req)
    def test_recovery_is_single_use_and_invalidates_login(self):
        data=v.Reset(name="local",password="replacement-123",key=self.key)
        result=v.reset(data)
        self.assertNotEqual(result["recovery"],self.key)
        with self.assertRaises(HTTPException):v.reset(data)
        with self.assertRaises(HTTPException):self.state()
    def test_cancel_and_cash_reservation(self):
        self.send(limit=950,lots=1000)
        with self.assertRaises(HTTPException):self.send(lots=100)
        x=self.state()
        self.assertGreater(x["reserved"],95000000)
        v.cancel(v.Cancel(id=x["limits"][0]["id"]),self.req)
        self.assertEqual(self.state()["reserved"],0)
    def test_gap_fill_then_stop_first(self):
        self.send(limit=980,sl=930,tp=1100)
        self.add(1,960,1200,910,1050)
        self.add(2,1010,1150,900,1000)
        with storage.connection() as db:
            ex.settle(db,T+2*D)
            self.assertEqual(db.execute("SELECT price FROM virtual_log ORDER BY id").fetchall(),[(960.0,),(930.0,)])
            self.assertEqual(db.execute("SELECT count(*) FROM v19_curve").fetchone()[0],3)
    def test_trailing_uses_previous_close_and_gap_exit(self):
        self.send(trail=5)
        self.add(1,1000,1300,970,1200)
        self.add(2,1110,1200,1090,1130)
        x=self.state()
        self.assertEqual(x["trades"][0]["reason"],"Trailing stop")
        self.assertEqual(x["trades"][0]["price"],1110)
    def test_sell_limit_and_tp(self):
        self.send(lots=2,tp=1250)
        self.send(side="Jual",limit=1050)
        with self.assertRaises(HTTPException):self.send(side="Jual",lots=2)
        self.add(1,1080,1090,1050,1060)
        self.add(2,1100,1300,1090,1240)
        self.assertEqual([x["price"] for x in self.state()["trades"]],[1250,1080,1000])
    def test_enable_and_disable(self):
        self.send()
        v.protect(v.Protect(code="BBCA",sl=950),self.req)
        self.assertTrue(self.state()["positions"][0]["active"])
        v.protect(v.Protect(code="BBCA"),self.req)
        self.add(1,900,980,880,950)
        self.assertEqual(self.state()["positions"][0]["lots"],1)