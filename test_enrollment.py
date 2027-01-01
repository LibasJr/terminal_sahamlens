import os, tempfile, unittest, secrets
from unittest.mock import patch
from pathlib import Path
from types import SimpleNamespace
from http.cookies import SimpleCookie
import storage, virtual as v, enrollment as e

original_delivery=e.deliver

class Enrollment(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for item in [patch.object(storage,'DB',Path(tmp.name)/'market.sqlite3'),patch.dict(os.environ,LENS_OTP_KEY=secrets.token_hex(32)),patch.object(e,'deliver')]:
            item.start()
            self.addCleanup(item.stop)
        v.init()
        self.email='one@example.invalid'
        self.password=secrets.token_hex(16)

    def activate(self,email):
        e.issue(email)
        data=v.Login(name=email,password=self.password,create=True,otp=e.deliver.call_args.args[1])
        resp=v.Response()
        v.login(data,resp)
        with self.assertRaises(v.HTTPException): v.login(data,v.Response())
        return SimpleNamespace(cookies={v.COOKIE:SimpleCookie(resp.headers['set-cookie'])[v.COOKIE].value})

    def test_activation(self):
        with storage.connection() as db:
            self.assertEqual(e.stage(db,[self.email])['new'],1)
            self.assertEqual(e.stage(db,[self.email],True)['new'],1)
        a=self.activate(self.email)
        b=self.activate('two@example.invalid')
        with v.session(a) as db: db.execute('UPDATE virtual_user SET cash=17')
        v.settle_manual()
        self.assertEqual(v.account(a)['cash'],17)
        self.assertEqual(v.account(b)['cash'],v.START)
        with storage.connection() as db: self.assertEqual(e.stage(db,[self.email],True)['existing'],1)
        v.logout(a,v.Response())
        self.assertFalse(v.status(a)['authenticated'])
        self.assertTrue(v.status(b)['authenticated'])
        v.login(v.Login(name=self.email,password=self.password),v.Response())

    def test_import(self):
        with storage.connection() as db:
            counts=e.stage(db,[self.email,self.email.upper(),'bad'],True)
            self.assertEqual((counts['invalid'],counts['duplicate']),(1,1))
            self.assertFalse(db.execute('SELECT 1 FROM members').fetchone())

    def test_limits(self):
        e.issue(self.email)
        code=e.deliver.call_args.args[1]
        with self.assertRaises(v.HTTPException): e.issue(self.email)
        data=v.Login(name=self.email,password=self.password,create=True,otp='')
        for _ in range(5):
            with self.assertRaises(v.HTTPException): v.login(data,v.Response())
        data.otp=code
        with self.assertRaises(v.HTTPException): v.login(data,v.Response())

    def test_expiry(self):
        e.issue(self.email)
        with storage.connection() as db: db.execute('UPDATE challenges SET sent=sent-301')
        data=v.Login(name=self.email,password=self.password,create=True,otp=e.deliver.call_args.args[1])
        with self.assertRaises(v.HTTPException): v.login(data,v.Response())

    def test_mail_failure(self):
        e.deliver.side_effect=OSError()
        with self.assertRaises(v.HTTPException): e.issue(self.email)
        with storage.connection() as db:
            self.assertFalse(db.execute('SELECT 1 FROM challenges').fetchone())
            self.assertFalse(db.execute('SELECT 1 FROM deliveries').fetchone())
            self.assertEqual(db.execute('SELECT count(*) FROM attempts').fetchone()[0],1)

    def test_disabled_and_conflict(self):
        with storage.connection() as db:
            result=e.stage(db,[self.email+'\tdisabled'],True)
            self.assertIn('batch',result)
            self.assertEqual(e.stage(db,[self.email],True)['issues'],[(1,'conflict')])
        e.issue(self.email)
        e.deliver.assert_not_called()
        with self.assertRaises(v.HTTPException): v.lookup(self.email)

    def test_interrupted_activation(self):
        import wallet_check
        with patch.object(v,'rotate',side_effect=RuntimeError):
            with self.assertRaises(RuntimeError): self.activate(self.email)
        with self.assertRaises(v.HTTPException): v.lookup(self.email)
        self.assertEqual(wallet_check.inspect(storage.DB.parent)['orphan'],1)

    def test_reconcile(self):
        import wallet_check
        a=self.activate(self.email)
        root=storage.DB.parent
        copy=root/'copy'
        self.assertTrue(wallet_check.clean(wallet_check.snapshot(root,copy)))
        with patch.object(storage,'DB',copy/'market.sqlite3'):
            self.assertEqual(v.account(a)['cash'],v.START)
        with storage.connection() as db:
            db.execute("UPDATE members SET status='disabled'")
        self.assertFalse(v.status(a)['authenticated'])

    def test_missing_wallet_isolated(self):
        with storage.connection() as db:
            db.execute("INSERT INTO members(email,wallet,status) VALUES(?,?,'active')",('lost@example.invalid','0'*32))
        a=self.activate(self.email)
        with patch.dict(os.environ,LENS_PUBLIC_ORIGIN='https://sahamlens.id'),patch.object(v.ex,'settle') as settle:
            self.assertEqual(v.settle_manual(),1)
            settle.assert_called_once()
            self.assertTrue(v.status(a)['authenticated'])

    def test_ip_budget(self):
        for n in range(15): e.issue(str(n)+self.email)
        with self.assertRaises(v.HTTPException) as x: e.issue(self.email)
        self.assertEqual(x.exception.status_code,429)

    def test_mail_tls(self):
        # Use the real delivery logic only against the two stub transports.
        fn=original_delivery
        with patch.dict(os.environ,LENS_SMTP_HOST='example.invalid',LENS_SMTP_FROM=self.email,
                        LENS_SMTP_USER='',LENS_SMTP_PASSWORD='',LENS_SMTP_PORT='587'),patch.object(e.smtplib,'SMTP') as start,patch.object(e.smtplib,'SMTP_SSL') as ssl:
            fn(self.email,'')
            transport=start.return_value.__enter__.return_value
            self.assertEqual([x[0] for x in transport.method_calls],['starttls','login','send_message'])
            os.environ['LENS_SMTP_PORT']='465'
            fn(self.email,'')
            ssl.return_value.__enter__.return_value.send_message.assert_called_once()

    def test_stale_public(self):
        from datetime import datetime,timezone
        day=int(datetime(2026,12,18,tzinfo=timezone.utc).timestamp())
        with patch.dict(os.environ,LENS_PUBLIC_ORIGIN='https://sahamlens.id'),patch.object(v.time,'time',return_value=day+86400):
            self.assertTrue(v.fresh(day))
            self.assertFalse(v.fresh(day-86400))
            self.assertFalse(v.fresh(None))

    def test_local_import_boundary(self):
        import asyncio,httpx,api
        async def exercise():
            origin='http://127.0.0.1'
            url='/api/bars'
            headers={'origin':origin,'x-sahamlens':'import'}
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=api.app),base_url=origin) as client:
                self.assertEqual((await client.post(url,headers=headers)).status_code,403)
                client.cookies.update(self.activate(self.email).cookies)
                self.assertEqual((await client.post(url)).status_code,403)
                self.assertEqual((await client.post(url,headers=headers)).status_code,422)
                self.assertEqual((await client.get('/healthz')).json(),{'online':True})
        asyncio.run(exercise())

    def test_public_boundary(self):
        import asyncio,httpx,api
        async def exercise():
            origin='https://sahamlens.id'
            headers={'origin':origin,'x-sahamlens':'virtual'}
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=api.app),base_url=origin) as client:
                url='/api/virtual/login'
                for h in ({},{**headers,'origin':'https://example.invalid'},{**headers,'host':'example.invalid'}):
                    self.assertEqual((await client.post(url,json={},headers=h)).status_code,403)
                for path in ('bars','import-week','history','issuers'):
                    self.assertEqual((await client.post('/api/'+path,headers={'origin':origin,'x-sahamlens':'import'})).status_code,403)
                data=dict(name=self.email,password=self.password,create=True)
                invalid=await client.post(url,json={**data,'otp':'bad'},headers=headers)
                self.assertEqual(invalid.status_code,422)
                self.assertNotIn(self.password,invalid.text)
                e.issue(self.email)
                res=await client.post(url,json={**data,'otp':e.deliver.call_args.args[1]},headers=headers)
                self.assertEqual(res.status_code,200)
                for flag in ('HttpOnly','Secure','SameSite=strict'): self.assertIn(flag,res.headers['set-cookie'])
                self.assertIn('no-store',res.headers['cache-control'])
                self.assertIn('frame-ancestors',res.headers['content-security-policy'])
                self.assertEqual((await client.get('/api/virtual/account',headers=headers)).status_code,200)
                self.assertEqual((await client.post('/api/virtual/logout',headers=headers,json={})).status_code,200)
                self.assertEqual((await client.get('/api/virtual/account',headers=headers)).status_code,401)
        with patch.dict(os.environ,LENS_PUBLIC_ORIGIN='https://sahamlens.id'):
            asyncio.run(exercise())
