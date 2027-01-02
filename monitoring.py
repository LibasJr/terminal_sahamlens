"""Local operator view of the terminal's actual runtime and market archive."""
from collections import Counter
from datetime import datetime, timedelta, timezone
import sqlite3
import time

from fastapi import APIRouter, HTTPException, Request

import re
from urllib3.exceptions import HTTPError as TransportError

import activity
import data_audit
import fundamental_archive
import fundamental_sync
import history
import job_history
import paper_compare
import session_journal
import issuers
import research
import storage
import virtual
from feed import WIB, yahoo_activity

router = APIRouter()
WIB_ZONE = timezone(timedelta(seconds=WIB))


def archive_status():
    started = time.monotonic()
    try:
        with storage.connection() as db:
            db.execute("BEGIN")
            mode = db.execute("PRAGMA journal_mode").fetchone()[0]
            session = db.execute("SELECT max(session) FROM daily_yahoo WHERE code='IHSG'").fetchone()[0]
            count, bars, aligned = db.execute("""
                SELECT count(*), coalesce(sum(bars),0), coalesce(sum(last=?),0)
                FROM (SELECT count(*) AS bars, max(session) AS last FROM daily_yahoo
                      WHERE code!='IHSG' GROUP BY code)
            """, (session,)).fetchone()
            checks = db.execute("SELECT stamp, note FROM daily_checks").fetchall()
    except (sqlite3.Error, OSError):
        return dict(ok=False), None
    database = dict(ok=True, mode=mode, ms=round((time.monotonic()-started)*1000))
    archive = dict(session=time.strftime('%Y-%m-%d', time.gmtime(session)) if session else None,
                   stocks=count, bars=bars, aligned=aligned,
                   last_checked=max((stamp for stamp, _ in checks), default=None),
                   errors=dict(Counter(note for _, note in checks if note)))
    return database, archive


@router.get("/api/admin/monitoring")
def snapshot(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Monitoring hanya tersedia di terminal lokal.")
    database, archive = archive_status()
    now = time.time()
    started = request.app.state.started_at
    active = not request.app.state.scheduler.done()
    local_now = datetime.fromtimestamp(now, WIB_ZONE)
    next_sync = history.next_auto_sync(local_now, history.auto_attempted)
    return dict(as_of=now, server=dict(started_at=started, uptime=max(0, int(now-started))),
                database=database, archive=archive, yahoo=yahoo_activity(),
                schedule=dict(active=active, hour=history.AUTO_HOUR, interval=history.AUTO_INTERVAL,
                              next_at=next_sync.timestamp() if active else None,
                              running=history.lock.locked(), job=history.state.copy()))


@router.get("/api/admin/activity")
def users(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Aktivitas hanya tersedia di terminal lokal.")
    now = int(time.time())
    with storage.connection() as db:
        members = db.execute("SELECT email,wallet,status FROM members ORDER BY email").fetchall()
        local = activity.snapshot(db, now)
    rows = []
    if local:
        rows.append(dict(**local, kind="Akun lokal", status="active"))
    for name, key, status in members:
        info = None
        unavailable = False
        if key and status == "active":
            try:
                with virtual.wallet(key) as db:
                    info = activity.snapshot(db, now)
                    unavailable = info is None
            except (HTTPException, sqlite3.Error, OSError):
                unavailable = True
        rows.append(dict(name=name, kind="Akun email", status=status, unavailable=unavailable,
                         last_login=info["last_login"] if info else None,
                         last_seen=info["last_seen"] if info else None,
                         online=info["online"] if info else False))
    rows.sort(key=lambda row: (not row["online"], -(row["last_seen"] or 0), row["name"].casefold()))
    return dict(as_of=now, window=activity.WINDOW, rows=rows)


@router.get("/api/admin/audit")
def audit(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Audit hanya tersedia di terminal lokal.")
    with storage.connection() as db:
        db.execute("BEGIN")
        return data_audit.inspect(db)


@router.get("/api/admin/fundamentals/{code}")
def fundamentals(request: Request, code: str):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Audit hanya tersedia di terminal lokal.")
    if not re.fullmatch("[A-Z]{4}", code) or code == "IHSG":
        raise HTTPException(422, "Gunakan kode emiten empat huruf.")
    with storage.connection() as db:
        master = issuers.latest(db)[3]
        issuer = master.get(code)
        if issuer is None:
            raise HTTPException(404, "Kode tidak ditemukan di master emiten lokal.")
        session = virtual.latest(db)
    observed, annual = fundamental_sync.snapshot(code)
    try:
        if observed is None:
            annual = research.annual(code, strict=True)
    except (OSError, TransportError, ValueError, TypeError, KeyError, IndexError):
        raise HTTPException(502, "Laporan Yahoo Finance belum bisa dibaca.")
    return dict(code=code, issuer=issuer["name"], annual=annual, fields=research.fields,
                date=time.strftime('%Y-%m-%d',time.gmtime(session)) if session is not None else None,
                fetched_at=observed or int(time.time()), source="Yahoo Finance", automatic=observed is not None)


@router.get("/api/admin/fundamental-history")
def fundamental_history(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Arsip fundamental hanya tersedia di terminal lokal.")
    return {"rows":fundamental_archive.versions(), "columns":fundamental_archive.COLUMNS,"sync":fundamental_sync.status()}


@router.post("/api/admin/fundamental-history")
async def import_fundamental_history(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Arsip fundamental hanya tersedia di terminal lokal.")
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw)+len(chunk)>fundamental_archive.LIMIT:
            raise HTTPException(413, "Berkas maksimal 1 MB.")
        raw.extend(chunk)
    from starlette.concurrency import run_in_threadpool
    try:
        rows = fundamental_archive.parse_csv(raw)
        return await run_in_threadpool(fundamental_archive.store,rows)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None


@router.get("/api/admin/job-history")
def job_runs(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Riwayat job hanya tersedia di terminal lokal.")
    return {"rows":job_history.entries()}


@router.get("/api/admin/signal-journal")
def signal_journal(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Audit jurnal hanya tersedia di terminal lokal.")
    return session_journal.read_plans(limit=90)


@router.get("/api/admin/paper-exits")
def paper_exits(request: Request):
    if virtual.public() or not virtual.trusted(request):
        raise HTTPException(403, "Paper trading hanya tersedia di terminal lokal.")
    with storage.connection() as db:
        paper_compare.init(db)
        return paper_compare.read(db)
