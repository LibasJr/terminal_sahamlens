"""EOD execution for the personal simulator. Caller owns the SQLite transaction."""
import time
import math
from fastapi import HTTPException

BUY=1.0015*1.001
SELL=.9975*.999

def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS v19_limits(id TEXT PRIMARY KEY, code TEXT,side TEXT,lots INTEGER,
        price REAL,sl REAL,tp REAL,trail REAL,start INTEGER,reserved INTEGER,status TEXT,filled REAL,session INTEGER);
    CREATE TABLE IF NOT EXISTS v19_rules(code TEXT PRIMARY KEY,trail REAL,peak REAL,start INTEGER);
    CREATE TABLE IF NOT EXISTS v19_curve(session INTEGER PRIMARY KEY, equity REAL);
    CREATE TABLE IF NOT EXISTS v19_recovery(id INTEGER PRIMARY KEY,digest BLOB);
    CREATE TABLE IF NOT EXISTS v19_reasons(nonce TEXT PRIMARY KEY,reason TEXT);
    """)

def first_day(session):
    now=int(time.time())+7*3600
    day=max(session//86400+1,now//86400+int(now%86400>=9*3600))
    while (day+3)%7>=5:
        day+=1
    return day*86400

def reserved(db):
    return db.execute("SELECT coalesce(sum(reserved),0) FROM v19_limits WHERE status='Menunggu'").fetchone()[0]

def holdings(db,k):
    return db.execute("SELECT lots,cost FROM virtual_positions WHERE code=?",(k,)).fetchone() or (0,0)

def protection(db,k,sl,tp,trail,anchor,start):
    if (sl and sl>=anchor) or (tp and tp<=anchor):
        raise HTTPException(400,"Batas rugi harus di bawah harga acuan dan target untung di atasnya.")
    db.execute("UPDATE virtual_positions SET sl=?,tp=? WHERE code=?",(sl,tp,k))
    db.execute("DELETE FROM v19_rules WHERE code=?",(k,))
    if sl or tp or trail:
        db.execute("INSERT INTO v19_rules VALUES(?,?,?,?)",(k,trail,anchor,start))

def trade(db,k,side,n,price,session,nonce,reason):
    held,cost=holdings(db,k)
    gross=price*n*100
    if side=="Beli":
        amount=round(gross*BUY)
        db.execute("""INSERT INTO virtual_positions VALUES(?,?,?,NULL,NULL)
        ON CONFLICT(code) DO UPDATE SET lots=excluded.lots,cost=excluded.cost""",(k,held+n,cost+amount))
        delta=-amount
        pnl=None
    else:
        if not 0<n<=held:
            raise HTTPException(400,"Lot virtual tidak cukup")
        amount=round(gross*SELL)
        basis=round(cost*n/held)
        pnl=amount-basis
        delta=amount
        if n==held:
            db.execute("DELETE FROM virtual_positions WHERE code=?",(k,))
            db.execute("DELETE FROM v19_rules WHERE code=?",(k,))
        else:
            db.execute("UPDATE virtual_positions SET lots=?,cost=? WHERE code=?",(held-n,cost-basis,k))
    db.execute("UPDATE virtual_user SET cash=cash+?",(delta,))
    db.execute("INSERT INTO virtual_log(stamp,session,code,side,lots,price,amount,pnl,nonce) VALUES(?,?,?,?,?,?,?,?,?)",
               (int(time.time()),session,k,side,n,price,amount,pnl,nonce))
    db.execute("INSERT INTO v19_reasons VALUES(?,?)",(nonce,reason))
    return amount

def submit(db,o):
    if db.execute("SELECT 1 FROM v19_limits WHERE id=? UNION SELECT 1 FROM virtual_log WHERE nonce=?",(o.nonce,o.nonce)).fetchone():
        raise HTTPException(409,"Order telah diproses")
    k=o.code
    ref=o.limit or o.price
    amount=round(o.lots*100*ref*BUY)
    held,_=holdings(db,k)
    if o.side=="Beli":
        if amount>db.execute("SELECT cash FROM virtual_user").fetchone()[0]-reserved(db):
            raise HTTPException(400,"Saldo virtual tidak cukup")
        if (o.sl and o.sl>=ref) or (o.tp and o.tp<=ref):
            raise HTTPException(400,"Batas rugi harus di bawah harga beli dan target untung di atasnya.")
    else:
        locked=db.execute("SELECT coalesce(sum(lots),0) FROM v19_limits WHERE code=? AND side='Jual' AND status='Menunggu'",(k,)).fetchone()[0]
        if held-locked<o.lots:
            raise HTTPException(400,"Lot tidak cukup atau sudah dipesan untuk dijual")
    start=first_day(o.session)
    if o.limit:
        db.execute("INSERT INTO v19_limits VALUES(?,?,?,?,?,?,?,?,?,?,'Menunggu',NULL,NULL)",
            (o.nonce,k,o.side,o.lots,ref,o.sl,o.tp,o.trail,start,amount if o.side=="Beli" else 0))
        return {"pending":True,"start":start}
    amount=trade(db,k,o.side,o.lots,ref,o.session,o.nonce,"Harga tutup")
    if o.side=="Beli" and (o.sl or o.tp or o.trail):
        protection(db,k,o.sl,o.tp,o.trail,ref,start)
    mark(db,o.session)
    return {"amount":amount}

def mark(db,t):
    cash=db.execute("SELECT cash FROM virtual_user").fetchone()[0]
    for k,n in db.execute("SELECT code,lots FROM virtual_positions"):
        q=db.execute("SELECT close FROM daily_yahoo WHERE code=? AND session=? AND volume>0 AND close>0",(k,t)).fetchone()
        if not q:return
        cash+=q[0]*n*100
    db.execute("INSERT OR REPLACE INTO v19_curve VALUES(?,?)",(t,cash))

def exit_price(op,hi,lo,sl,tp,trail,peak):
    moving=peak*(1-trail/100) if trail else 0
    stop=max(sl or 0,moving)
    reason="Trailing stop" if moving and moving>=(sl or 0) else "Batas rugi"
    if op<=stop:return op,reason
    if tp and op>=tp:return op,"Target untung"
    if lo<=stop:return stop,reason
    if tp and hi>=tp:return tp,"Target untung"
    return None

def process(db,t):
    codes=db.execute("""SELECT code FROM v19_rules WHERE start<=?
        UNION SELECT code FROM v19_limits WHERE start<=? AND status='Menunggu'""",(t,t)).fetchall()
    for (k,) in codes:
        quote=db.execute("SELECT open,high,low,close FROM daily_yahoo WHERE code=? AND session=? AND volume>0",(k,t)).fetchone()
        if not quote:continue
        op,hi,lo,close=quote
        if not (0<lo<=min(op,close)<=max(op,close)<=hi and math.isfinite(hi)):continue
        rule=db.execute("""SELECT sl,tp,trail,peak FROM v19_rules JOIN virtual_positions USING(code)
            WHERE code=? AND start<=?""",(k,t)).fetchone()
        if rule:
            hit=exit_price(op,hi,lo,*rule)
            if hit:
                trade(db,k,"Jual",holdings(db,k)[0],hit[0],t,f"auto:{k}:{t}",hit[1])
                db.execute("UPDATE v19_limits SET status='Dibatalkan',session=? WHERE code=? AND status='Menunggu'",(t,k))
                continue
            db.execute("UPDATE v19_rules SET peak=max(peak,?) WHERE code=?",(close,k))
        rows=db.execute("""SELECT id,side,lots,price,sl,tp,trail FROM v19_limits
         WHERE code=? AND start<=? AND status='Menunggu' ORDER BY rowid""",(k,t)).fetchall()
        for key,side,n,limit,sl,tp,trail in rows:
            if side=="Beli":
                if lo>limit:continue
                price=min(op,limit)
            else:
                if hi<limit:continue
                price=max(op,limit)
            trade(db,k,side,n,price,t,key,"Limit")
            db.execute("UPDATE v19_limits SET status='Terisi',filled=?,session=? WHERE id=?",(price,t,key))
            if side=="Beli" and (sl or tp or trail):
                # Intraday path unknown. Protective orders start the following session.
                protection(db,k,sl,tp,trail,limit,t+86400)
                db.execute("UPDATE v19_rules SET peak=max(?,?) WHERE code=?",(price,close,k))

def settle(db,stamp):
    if not stamp or not db.execute("SELECT 1 FROM virtual_user").fetchone():return
    last=db.execute("SELECT max(session) FROM v19_curve").fetchone()[0]
    if not last:
        mark(db,stamp)
        return
    for (t,) in db.execute("SELECT session FROM daily_yahoo WHERE code='IHSG' AND session>? AND session<=? ORDER BY session",(last,stamp)).fetchall():
        process(db,t)
        mark(db,t)
        db.execute("INSERT OR IGNORE INTO v19_curve VALUES(?,NULL)",(t,))

def extras(db):
    limits=[dict(id=i,code=k,side=s,lots=n,price=p,start=d,status=z,filled=f,session=t) for i,k,s,n,p,d,z,f,t in db.execute(
        "SELECT id,code,side,lots,price,start,status,filled,session FROM v19_limits ORDER BY status='Menunggu' DESC,rowid DESC")]
    return dict(reserved=reserved(db),limits=limits,curve=db.execute("SELECT session,equity FROM v19_curve ORDER BY session").fetchall(),
        hasRecovery=bool(db.execute("SELECT 1 FROM v19_recovery").fetchone()))
