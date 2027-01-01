import unittest,tempfile
from unittest.mock import patch
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4
import storage
import virtual as v
from fastapi import Response,HTTPException
from http.cookies import SimpleCookie

class DemoTests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        p=patch.object(storage,"DB",Path(tmp.name)/"test.db")
        p.start()
        self.addCleanup(p.stop)
        v.init()
        # Existing v0.19 local account, without an email.
        salt=v.secrets.token_bytes(16)
        digest=v.hashlib.scrypt(b"legacy-test-only",salt=salt,n=32768,r=8,p=1,maxmem=67108864)
        with storage.connection() as db:
            db.execute("INSERT INTO virtual_user VALUES(1,'local',?,?,NULL,0,0,0,?)",(salt,digest,v.START))
        self.guest=SimpleNamespace(cookies={})
        with storage.connection() as db:
            for code in ("IHSG","BBCA"):
                db.execute("INSERT INTO daily_yahoo VALUES(?,1798588800,990,1020,970,1000,1000000)",(code,))
        self.login=v.Login(name="local",password="legacy-test-only")
        response=Response()
        v.login(self.login,response)
        token=SimpleCookie(response.headers["set-cookie"])[v.COOKIE].value
        self.r=SimpleNamespace(cookies={v.COOKIE:token})
    def ticket(self,**kw):
        args=dict(side="Beli",code="BBCA",price=1000,session=1798588800,lots=1,nonce=str(uuid4()))
        return v.Order(**{**args,**kw})
    def test_login_logout_and_access(self):
        self.assertEqual(v.account(self.r)["cash"],100000000)
        with self.assertRaises(HTTPException):v.login(v.Login(name="local",password="legacy-test-only",create=True),Response())
        with self.assertRaises(HTTPException):v.login(v.Login(name="local",password="incorrect-pass"),Response())
        with self.assertRaises(HTTPException):v.account(self.guest)
        with self.assertRaises(HTTPException):v.order(self.ticket(),self.guest)
        v.logout(self.r,Response())
        with self.assertRaises(HTTPException):v.account(self.r)
    def test_validation(self):
        for o in [self.ticket(price=10),self.ticket(side="Jual"),self.ticket(code="IHSG"),self.ticket(session=1),self.ticket(lots=999999),self.ticket(sl=1500),self.ticket(tp=500)]:
            with self.assertRaises(HTTPException):v.order(o,self.r)
        self.assertFalse(v.account(self.r)["trades"])
    def test_ledger(self):
        o=self.ticket(lots=2,sl=900,tp=1100)
        cost=v.order(o,self.r)["amount"]
        with self.assertRaises(HTTPException):v.order(o,self.r)
        self.assertEqual(v.account(self.r)["positions"][0]["lots"],2)
        amount=v.order(self.ticket(side="Jual"),self.r)["amount"]
        self.assertEqual(v.account(self.r)["positions"][0]["lots"],1)
        v.order(self.ticket(side="Jual"),self.r)
        a=v.account(self.r)
        self.assertFalse(a["positions"])
        self.assertEqual(a["cash"],100000000-cost+amount*2)
        self.assertEqual(sum(x["pnl"] or 0 for x in a["trades"]),a["cash"]-100000000)