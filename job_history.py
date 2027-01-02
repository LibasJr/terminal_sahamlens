"""Persistent summaries for real background work."""
import sqlite3
import time

from storage import connection

JOBS = {
    "prices": "Sinkronisasi harga harian",
    "fundamentals": "Sinkronisasi fundamental",
    "journal": "Jurnal sinyal dan Radar Harian",
}


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS job_runs (
        id INTEGER PRIMARY KEY, job TEXT NOT NULL, source TEXT NOT NULL,
        started INTEGER NOT NULL, finished INTEGER, status TEXT NOT NULL,
        note TEXT, processed INTEGER, failed INTEGER, imported INTEGER)""")


def start(job, source, started=None):
    with connection() as db:
        init(db)
        return db.execute("""INSERT INTO job_runs(job,source,started,status)
            VALUES(?,?,?,'running')""", (job,source,int(time.time()) if started is None else started)).lastrowid


def finish(job_id, status, note, *, processed=None, failed=None, imported=None):
    with connection() as db:
        db.execute("""UPDATE job_runs SET finished=?,status=?,note=?,processed=?,failed=?,imported=?
            WHERE id=? AND finished IS NULL""",
            (int(time.time()),status,note,processed,failed,imported,job_id))


def entries():
    now = int(time.time())
    with connection() as db:
        init(db)
        db.row_factory = sqlite3.Row
        rows = [dict(row) for row in db.execute("SELECT * FROM job_runs ORDER BY id DESC LIMIT 150")]
    for row in rows:
        row["label"] = JOBS[row["job"]]
        if row["status"] == "running" and now-row["started"] > 3600:
            row["status"] = "unconfirmed"
    return rows
