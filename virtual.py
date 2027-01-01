"""Personal, local virtual account. Never routes an order to a broker."""
import asyncio
import execution as ex
import hashlib
import json
import secrets
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from fastapi import APIRouter, Request, Response, HTTPException, Depends
from pydantic import BaseModel, Field
from typing import Literal
from storage import connection
import history
from feed import WIB

START = 100_000_000
COOKIE = "lens_virtual"
def guard(request:Request, response:Response):
    response.headers["Cache-Control"]="no-store"
    origin=request.headers.get("origin")
    if (request.url.hostname not in ("localhost","127.0.0.1","::1") or
        request.headers.get("x-sahamlens")!="virtual" or
        request.headers.get("sec-fetch-site","same-origin")!="same-origin" or
        (origin and urlsplit(origin).netloc!=request.url.netloc)):
        raise HTTPException(403,"Gunakan terminal lokal")

router=APIRouter(prefix="/api/virtual",dependencies=[Depends(guard)])

def init():
    history.init()
    with connection() as db:
        ex.init(db)
        db.executescript("""
        CREATE TABLE IF NOT EXISTS virtual_user(id INTEGER PRIMARY KEY CHECK(id=1),
        name TEXT,salt BLOB,digest BLOB,token TEXT,expires INTEGER,failed INTEGER,cooldown INTEGER,cash INTEGER);
        CREATE TABLE IF NOT EXISTS virtual_positions(code TEXT PRIMARY KEY,lots INTEGER,cost INTEGER,sl REAL,tp REAL);
        CREATE TABLE IF NOT EXISTS virtual_log(id INTEGER PRIMARY KEY,stamp INTEGER,session INTEGER,code TEXT,
        side TEXT,lots INTEGER,price REAL,amount INTEGER,pnl INTEGER,nonce TEXT UNIQUE);
        CREATE TABLE IF NOT EXISTS paper_snapshot(id INTEGER PRIMARY KEY,stamp INTEGER,payload TEXT);
        """)

def authorize(db,request):
    token=request.cookies.get(COOKIE,"")
    row=db.execute("SELECT name,cash FROM virtual_user WHERE token=? AND expires>?",
                   (hashlib.sha256(token.encode()).hexdigest(),time.time())).fetchone()
    if not token or not row:
        raise HTTPException(401,"Silakan masuk")
    return row

class Login(BaseModel):
    name:str=Field(min_length=2,max_length=40,pattern=r"^[A-Za-z0-9_.-]+$")
    password:str=Field(min_length=10,max_length=128)
    create:bool=False

@router.get("/status")
def status(request:Request):
    with connection() as db:
        try:
            authorize(db,request)
            return {"authenticated":True}
        except HTTPException:
            return {"authenticated":False,"setup":not db.execute("SELECT 1 FROM virtual_user").fetchone()}

@router.post("/login")
def login(data:Login,response:Response):
    now=int(time.time())
    token=secrets.token_urlsafe(32)
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        row=db.execute("SELECT name,salt,digest,failed,cooldown FROM virtual_user").fetchone()
        if bool(row)==data.create:
            raise HTTPException(409,"Muat ulang halaman login")
        if row and row[4]>now:
            raise HTTPException(429,"Tunggu satu menit sebelum mencoba lagi")
        salt=row[1] if row else secrets.token_bytes(16)
        digest=hashlib.scrypt(data.password.encode(),salt=salt,n=32768,r=8,p=1,maxmem=67108864)
        recovery=None
        if not row:
            recovery=rotate(db)
            db.execute("INSERT INTO virtual_user VALUES(1,?,?,?,NULL,0,0,0,?)",(data.name,salt,digest,START))
        elif not secrets.compare_digest(row[2],digest) or row[0]!=data.name:
            db.execute("UPDATE virtual_user SET failed=?,cooldown=?",((row[3]+1)%5,now+60 if row[3]>=4 else 0))
            db.commit()
            raise HTTPException(401,"Nama atau kata sandi salah")
        db.execute("UPDATE virtual_user SET failed=0,cooldown=0,token=?,expires=?",
                   (hashlib.sha256(token.encode()).hexdigest(),now+28800))
    response.set_cookie(COOKIE,token,httponly=True,samesite="strict",max_age=28800,path="/api/virtual")
    return {"ok":True,"recovery":recovery}

def rotate(db):
    key=secrets.token_urlsafe(24)
    db.execute("INSERT OR REPLACE INTO v19_recovery VALUES(1,?)",(hashlib.sha256(key.encode()).digest(),))
    return key

class Reset(Login):
    key:str=Field(min_length=20,max_length=100)

@router.post("/reset")
def reset(data:Reset):
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        row=db.execute("SELECT name,v19_recovery.digest FROM virtual_user JOIN v19_recovery USING(id)").fetchone()
        if not row or row[0]!=data.name or not secrets.compare_digest(row[1],hashlib.sha256(data.key.strip().encode()).digest()):
            raise HTTPException(400,"Nama pengguna atau kode pemulihan salah.")
        salt=secrets.token_bytes(16)
        digest=hashlib.scrypt(data.password.encode(),salt=salt,n=32768,r=8,p=1,maxmem=67108864)
        db.execute("UPDATE virtual_user SET salt=?,digest=?,token=NULL,expires=0,failed=0,cooldown=0",(salt,digest))
        return {"recovery":rotate(db)}

@router.post("/recovery")
def recovery(request:Request):
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        authorize(db,request)
        return {"recovery":rotate(db)}

@router.post("/logout")
def logout(request:Request,response:Response):
    with connection() as db:
        authorize(db,request)
        db.execute("UPDATE virtual_user SET token=NULL,expires=0")
    response.delete_cookie(COOKIE,path="/api/virtual")
    return {"ok":True}

def latest(db):
    cutoff=(int(time.time())+WIB-985*60)//86400*86400
    return db.execute("SELECT MAX(session) FROM daily_yahoo WHERE code='IHSG' AND session<=?",(cutoff,)).fetchone()[0]

class Order(BaseModel):
    code:str=Field(pattern=r"^[A-Z]{4}$")
    lots:int=Field(strict=True,ge=1,le=1000000)
    side:Literal["Beli","Jual"]
    session:int
    price:float=Field(gt=0,allow_inf_nan=False)
    sl:float|None=Field(default=None,gt=0,allow_inf_nan=False)
    tp:float|None=Field(default=None,gt=0,allow_inf_nan=False)
    limit:float|None=Field(default=None,gt=0,le=1e9,allow_inf_nan=False)
    trail:float|None=Field(default=None,gt=0,lt=100,allow_inf_nan=False)
    nonce:str=Field(pattern=r"^[a-f0-9-]{36}$")

@router.post("/order")
def order(o:Order,request:Request):
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        authorize(db,request)
        if db.execute("SELECT 1 FROM virtual_log WHERE nonce=?",(o.nonce,)).fetchone():
            raise HTTPException(409,"Order telah diproses")
        if history.lock.locked() or o.session!=latest(db) or o.code=="IHSG":
            raise HTTPException(409,"Tunggu sinkronisasi dan muat ulang harga")
        quote=db.execute("SELECT close FROM daily_yahoo WHERE code=? AND session=? AND volume>0",(o.code,o.session)).fetchone()
        if not quote or quote[0]!=o.price:
            raise HTTPException(409,"Harga tidak tersedia atau berubah")
        ex.settle(db,o.session)
        return ex.submit(db,o)

class Cancel(BaseModel):
    id:str

@router.post("/cancel")
def cancel(data:Cancel,request:Request):
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        authorize(db,request)
        if history.lock.locked():raise HTTPException(409,"Tunggu sinkronisasi selesai")
        ex.settle(db,latest(db))
        if not db.execute("UPDATE v19_limits SET status='Dibatalkan' WHERE id=? AND status='Menunggu'",(data.id,)).rowcount:
            raise HTTPException(409,"Pesanan sudah tidak aktif")
        return {"ok":True}

class Protect(BaseModel):
    code:str=Field(pattern=r"^[A-Z]{4}$")
    sl:float|None=Field(default=None,gt=0,allow_inf_nan=False)
    tp:float|None=Field(default=None,gt=0,allow_inf_nan=False)
    trail:float|None=Field(default=None,gt=0,lt=100,allow_inf_nan=False)

@router.post("/protect")
def protect(data:Protect,request:Request):
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        authorize(db,request)
        if history.lock.locked():raise HTTPException(409,"Tunggu sinkronisasi selesai")
        stamp=latest(db)
        ex.settle(db,stamp)
        q=db.execute("SELECT close FROM daily_yahoo WHERE code=? AND session=? AND volume>0",(data.code,stamp)).fetchone()
        if not q or not ex.holdings(db,data.code)[0]:
            raise HTTPException(409,"Posisi atau harga tidak tersedia")
        ex.protection(db,data.code,data.sl,data.tp,data.trail,q[0],ex.first_day(stamp))
        return {"ok":True}

message="Menunggu arsip 2027"
@router.get("/account")
def account(request:Request):
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        authorize(db,request)
        stamp=latest(db)
        if not history.lock.locked():ex.settle(db,stamp)
        name,cash=authorize(db,request)
        quotes=dict(db.execute("SELECT code,close FROM daily_yahoo WHERE session=? AND code!='IHSG' AND volume>0 AND close>0 ORDER BY code",(stamp,)))
        positions=[dict(code=k,lots=n,cost=c,sl=s,tp=t,trail=r,peak=p,active=start) for k,n,c,s,t,r,p,start in db.execute("SELECT code,lots,cost,sl,tp,trail,peak,start FROM virtual_positions LEFT JOIN v19_rules USING(code)")]
        trades=[dict(stamp=a,session=b,code=c,side=d,lots=e,price=f,amount=g,pnl=h,reason=r) for a,b,c,d,e,f,g,h,r in db.execute("SELECT stamp,session,code,side,lots,price,amount,pnl,reason FROM virtual_log LEFT JOIN v19_reasons USING(nonce) ORDER BY id DESC LIMIT 100")]
        paper=db.execute("SELECT payload FROM paper_snapshot WHERE id=1").fetchone()
        return dict(name=name,cash=cash,initial=START,session=stamp,quotes=quotes,positions=positions,trades=trades,
                    paper=json.loads(paper[0]) if paper else None,message=message,**ex.extras(db))

def update_paper():
    global message
    with connection() as db:
        stamp=latest(db)
        last=db.execute("SELECT stamp,payload FROM paper_snapshot WHERE id=1").fetchone()
    if not stamp or stamp<1798761600:
        message="Menunggu penutupan IHSG pertama tahun 2027"
        return
    if last and last[0]>=stamp:
        message="Arsip sudah diproses"
        return
    message="Menghitung empat strategi"
    data=json.loads(history.lab_snapshot().body)
    if len(data["index"])<21:
        return
    # Only fully published sessions are eligible. Never manufacture missing bars.
    cutoff=min(stamp,1830297600-86400)
    data["index"]=[x for x in data["index"] if x[0]<=cutoff]
    if not data["index"] or data["index"][-1][0]<1798761600:
        return
    if sum(rows[-1][0]==data["index"][-1][0] for rows in data["series"].values())<len(data["series"])*.7:
        message="Menunggu minimal 70% seri selaras dengan IHSG"
        return
    result=subprocess.run(["node","run-paper.mjs"],cwd=Path(__file__).parent,
        input=json.dumps(dict(snapshot=data,state=json.loads(last[1]) if last else None)),
        capture_output=True,text=True,encoding="utf-8",timeout=180)
    if result.returncode:
        message=next((x for x in result.stderr.splitlines() if x.startswith("Error:")),"Periksa Node.js 24 dan kelengkapan arsip")
        return
    payload=json.loads(result.stdout)
    with connection() as db:
        db.execute("INSERT INTO paper_snapshot VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET stamp=excluded.stamp,payload=excluded.payload WHERE excluded.stamp>stamp",
                   (stamp,json.dumps(payload)))
    message="Arsip sudah diproses"

def settle_manual():
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        ex.settle(db,latest(db))

async def scheduler():
    global message
    attempted=None
    while True:
        try:
            dt=datetime.fromtimestamp(time.time()+WIB,timezone.utc)
            if dt.weekday()<5 and dt.hour>=17 and attempted!=dt.date() and history.lock.acquire(False):
                attempted=dt.date()
                message="Sinkronisasi Yahoo"
                try:
                    await asyncio.to_thread(history.sync,["IHSG",*history.universe()],int(time.time()))
                finally:
                    history.lock.release()
            if not history.lock.locked():
                await asyncio.to_thread(settle_manual)
                await asyncio.to_thread(update_paper)
        except Exception as exc:
            message="Periksa sinkronisasi arsip atau Node.js 24 · "+type(exc).__name__
        await asyncio.sleep(60)
