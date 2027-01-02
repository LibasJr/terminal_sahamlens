"""Incremental sync of Yahoo snapshots and published reports from a local inbox."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
import time

from fastapi import HTTPException

import fundamental_archive
import issuers
import research
import storage

INTERVAL = 20 * 60
FRESH = 24 * 3600
RETRY = 6 * 3600
BATCH = 16
PRIORITY = ("BBCA","BBRI","BMRI","TLKM","ASII","UNVR","ICBP","INDF","ANTM","PGAS")


def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS fundamental_yahoo (
      code TEXT PRIMARY KEY, checked INTEGER NOT NULL, retry_at INTEGER NOT NULL,
      observed INTEGER, payload TEXT, note TEXT);
    CREATE TABLE IF NOT EXISTS fundamental_inbox (
      path TEXT PRIMARY KEY, digest TEXT, checked INTEGER NOT NULL, added INTEGER NOT NULL, note TEXT);
    CREATE TABLE IF NOT EXISTS fundamental_job (
      id INTEGER PRIMARY KEY CHECK(id=1), started INTEGER, finished INTEGER, next_at INTEGER NOT NULL,
      note TEXT, checked INTEGER NOT NULL DEFAULT 0);
    INSERT OR IGNORE INTO fundamental_job(id,next_at) VALUES(1,0);
    """)


def inbox():
    folder = Path(os.getenv("LENS_FUNDAMENTAL_INBOX") or storage.DB.parent / "fundamental-inbox")
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def sync_inbox():
    imported = failed = 0
    paths = sorted(inbox().glob("*.csv"))
    legacy = os.getenv("LENS_LEGACY_FUNDAMENTAL_CSV")
    if legacy:
        paths.append(Path(legacy))
    for path in dict.fromkeys(paths):
        try:
            with path.open("rb") as stream:
                raw = stream.read(fundamental_archive.LIMIT+1)
            digest = hashlib.sha256(raw).hexdigest()
        except OSError:
            digest = None
            raw = None
        with storage.connection() as db:
            previous = db.execute("SELECT digest,note FROM fundamental_inbox WHERE path=?", (str(path),)).fetchone()
        if previous and digest and previous[0]==digest and previous[1]!="Master emiten belum tersedia":
            continue
        note = ""
        added = 0
        try:
            if raw is None:
                raise ValueError("Berkas ekspor belum tersedia")
            if not issuers.universe():
                raise ValueError("Master emiten belum tersedia")
            result = fundamental_archive.store(fundamental_archive.parse_csv(raw))
            added = result["added"]
        except HTTPException:
            note = "Master emiten belum tersedia"
        except ValueError as error:
            note = str(error)
        imported += added
        failed += bool(note)
        with storage.connection() as db:
            db.execute("INSERT OR REPLACE INTO fundamental_inbox VALUES(?,?,?,?,?)",
                       (str(path),digest,int(time.time()),added,note))

    return imported, failed


def claim(now):
    with storage.connection() as db:
        init(db)
        update = db.execute("""UPDATE fundamental_job SET started=?,finished=NULL,next_at=?,note='Sedang berjalan',checked=0
            WHERE id=1 AND next_at<=?""", (now,now+INTERVAL,now))
        return bool(update.rowcount)


def due_codes(now):
    with storage.connection() as db:
        master = issuers.latest(db)[3]
        due = dict(db.execute("SELECT code,retry_at FROM fundamental_yahoo"))
    return sorted((k for k in master if k not in due or due[k]<=now),
                  key=lambda k: (due.get(k,0), PRIORITY.index(k) if k in PRIORITY else len(PRIORITY), k))[:BATCH]


def persist(code, now, rows, note):
    payload = json.dumps(rows,sort_keys=True,allow_nan=False) if rows else None
    with storage.connection() as db:
        db.execute("""INSERT INTO fundamental_yahoo VALUES(?,?,?,?,?,?)
            ON CONFLICT(code) DO UPDATE SET checked=excluded.checked,retry_at=excluded.retry_at,
            observed=coalesce(excluded.observed,observed),payload=coalesce(excluded.payload,payload),note=excluded.note""",
            (code,now,now+(FRESH if rows else RETRY),now if rows else None,payload,note))


def run_once(source="server"):
    now = int(time.time())
    if not claim(now):
        return
    from job_history import start, finish
    job_id = start("fundamentals",source)
    checked = failed = imported = rejected = 0
    outcome = "done"
    wait = INTERVAL
    note = "Selesai"
    try:
        imported, rejected = sync_inbox()
        for code in due_codes(now):
            try:
                rows = research.annual(code, strict=True)
                issue = "" if rows else "Laporan tidak tersedia"
            except HTTPException as error:
                if error.status_code == 429:
                    note = "Yahoo membatasi permintaan, jeda 2 jam"
                    outcome = "partial"
                    wait = 2 * 3600
                    break
                rows,issue = [], "Respons Yahoo gagal"
            except (OSError, ValueError, TypeError, KeyError, IndexError, research.TransportError):
                rows,issue = [], "Laporan belum bisa dibaca"
            persist(code, int(time.time()), rows, issue)
            checked += 1
            failed += bool(issue)
        if failed or rejected:
            outcome = "partial"
            if note == "Selesai":
                note = f"Selesai dengan catatan: {failed} emiten dan {rejected} berkas bermasalah."
    except Exception:
        outcome = "failed"
        note = "Sinkronisasi terhenti, periksa log server"
        raise
    finally:
        with storage.connection() as db:
            db.execute("UPDATE fundamental_job SET finished=?,next_at=?,note=?,checked=? WHERE id=1 AND started=?",
                       (int(time.time()),max(now+wait,int(time.time())),note,checked,now))

        finish(job_id,outcome,note,processed=checked,failed=failed,imported=imported)
    return True


def snapshot(code):
    """Latest fetched Yahoo statements. The fetch timestamp is not a filing date."""
    with storage.connection() as db:
        init(db)
        row = db.execute("SELECT observed,payload FROM fundamental_yahoo WHERE code=? AND payload IS NOT NULL",(code,)).fetchone()
    return (row[0],json.loads(row[1])) if row else (None,[])


def status():
    with storage.connection() as db:
        init(db)
        started,finished,next_at,note,checked = db.execute(
            "SELECT started,finished,next_at,note,checked FROM fundamental_job WHERE id=1").fetchone()
        coverage = db.execute("SELECT count(*) FROM fundamental_yahoo WHERE observed IS NOT NULL").fetchone()[0]
        fresh = db.execute("SELECT count(*) FROM fundamental_yahoo WHERE observed>=?",(time.time()-FRESH,)).fetchone()[0]
        files = [dict(file=Path(path).name, checked=t, added=n, note=msg) for path,t,n,msg in db.execute(
            "SELECT path,checked,added,note FROM fundamental_inbox ORDER BY checked DESC LIMIT 10")]
    return dict(started=started,finished=finished,next_at=next_at or None,note=note,checked=checked,
                coverage=coverage,fresh=fresh,files=files,interval=INTERVAL//60,batch=BATCH)


async def scheduler():
    while True:
        try:
            await asyncio.to_thread(run_once)
        except Exception:
            import logging
            logging.getLogger(__name__).exception("Fundamental sync failed")
        await asyncio.sleep(60)


if __name__ == "__main__":
    if run_once("cron"):
        print(json.dumps(status(),ensure_ascii=False))
