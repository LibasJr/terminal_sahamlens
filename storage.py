"""Local minute store. Times use the terminal's WIB wall-clock convention."""
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from fastapi import APIRouter, HTTPException

DB = Path(__file__).parent / ".local" / "market.sqlite3"
router = APIRouter()
fields = ("time","open","high","low","close","volume")

@contextmanager
def connection():
    DB.parent.mkdir(exist_ok=True)
    db = sqlite3.connect(DB, timeout=15)
    try:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""CREATE TABLE IF NOT EXISTS bars(
          source TEXT, code TEXT, time INTEGER, open REAL, high REAL, low REAL,
          close REAL, volume REAL, PRIMARY KEY(source,code,time)) WITHOUT ROWID""")
        with db:
            yield db
    finally:
        db.close()

def save(source, market):
    if not market:
        return
    with connection() as db:
        db.executemany("""INSERT OR REPLACE INTO bars VALUES(?,?,?,?,?,?,?,?)""",
            ((source,code,*(b[k] for k in fields)) for code,series in market.items() for b in series))

@router.get("/api/library")
def inventory():
    with connection() as db:
        db.row_factory=sqlite3.Row
        return [dict(row) for row in db.execute("""SELECT source,code,MIN(time) first,
        MAX(time) last,COUNT(*) n,COUNT(DISTINCT time/86400) days
        FROM bars GROUP BY source,code ORDER BY days DESC,code""")]

@router.get("/api/library/bars")
def history(source:str, symbols:str, days:int=10):
    keys=list(dict.fromkeys(symbols.upper().split(",")))
    if not 1<=days<=60 or not 1<=len(keys)<=12:
        raise HTTPException(422,"Pilih 1–12 saham dan 1–60 sesi.")
    out={}
    with connection() as db:
        for k in keys:
            rows=db.execute("""SELECT time,open,high,low,close,volume FROM bars
            WHERE source=? AND code=? AND time/86400 IN (
            SELECT DISTINCT time/86400 AS day FROM bars WHERE source=? AND code=?
            ORDER BY day DESC LIMIT ?) ORDER BY time""",(source,k,source,k,days))
            data=[dict(zip(fields,row)) for row in rows]
            if data:
                out[k]=data
    if not out:
        raise HTTPException(404,"Tidak ada candle tersimpan untuk pilihan ini.")
    return out
