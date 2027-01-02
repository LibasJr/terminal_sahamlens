"""Daily prospective journal backed by completed Yahoo sessions in SQLite."""
import asyncio
import json
import logging
from pathlib import Path
import subprocess
import time

from fastapi import APIRouter

from feed import WIB
import history
import issuers
import job_history
import paper_compare
from storage import connection

router = APIRouter()
HORIZONS = (1, 3, 5)
OPEN = 9 * 3600
status = "Menunggu pemeriksaan jadwal"


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS session_plans (
      session INTEGER PRIMARY KEY, published INTEGER NOT NULL, plan TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS session_radar (
      id INTEGER PRIMARY KEY CHECK(id=1), session INTEGER NOT NULL, captured INTEGER NOT NULL,
      payload TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS session_outcomes (
      session INTEGER NOT NULL, code TEXT NOT NULL, horizon INTEGER NOT NULL,
      entry_day INTEGER NOT NULL, exit_day INTEGER NOT NULL, result TEXT NOT NULL,
      PRIMARY KEY(session,code,horizon)) WITHOUT ROWID""")


def cutoff(now):
    return (now + WIB - 985 * 60) // history.DAY * history.DAY


def calculate(payload):
    result = subprocess.run(
        ["node", "run-session.mjs"], cwd=Path(__file__).parent,
        input=json.dumps(payload, allow_nan=False), capture_output=True,
        encoding="utf-8", timeout=60, check=True)
    return json.loads(result.stdout)


def read_bar(db, code, stamp):
    row = db.execute("""SELECT session,open,high,low,close,volume
        FROM daily_yahoo WHERE code=? AND session=?""",(code,stamp)).fetchone()
    return dict(zip(("time","open","high","low","close","volume"),row)) if row else None


def settle(now):
    """Use the IHSG calendar. Retry missing OHLC and keep completed results fixed."""
    with connection() as db:
        init(db)
        plans = db.execute("""SELECT session,published,plan FROM session_plans AS p
            WHERE json_array_length(plan,'$.picks')*3 >
              (SELECT count(*) FROM session_outcomes WHERE session=p.session
               AND json_extract(result,'$.state') IN ('done','late'))
            ORDER BY session""").fetchall()
        if not plans:
            return 0
        dates = [stamp for (stamp,) in db.execute(
            "SELECT session FROM daily_yahoo WHERE code='IHSG' AND session<=? ORDER BY session",(cutoff(now),))]
        fixed = {(stamp,code,h) for stamp,code,h in db.execute("""SELECT session,code,horizon
            FROM session_outcomes WHERE json_extract(result,'$.state') IN ('done','late')""")}
        positions = {stamp:i for i,stamp in enumerate(dates)}
        previous = {(stamp,code,h): (entry,exit,json.loads(result))
                    for stamp,code,h,entry,exit,result in db.execute(
                        "SELECT session,code,horizon,entry_day,exit_day,result FROM session_outcomes")}
        direct, jobs, keys = [], [], []
        for stamp,published,raw in plans:
            plan = json.loads(raw)
            start = positions.get(stamp)
            if start is None or len(dates) <= start + 1:
                continue
            future = dates[start+1:start+6]
            late = published + WIB >= future[0] + OPEN
            for pick in plan["picks"]:
                code = pick["code"]
                bars = [read_bar(db,code,t) for t in future]
                reference = read_bar(db,code,stamp)
                for h in HORIZONS:
                    if len(future)<h or (stamp,code,h) in fixed:
                        continue
                    key = (stamp,code,h,future[0],future[h-1])
                    if late:
                        direct.append((*key,json.dumps(dict(state="late"))))
                    else:
                        keys.append(key)
                        jobs.append(dict(path=bars[:h],atr=pick["atr"],costs=plan["costs"],
                                         anchor=pick["price"],reference=reference["close"] if reference else None))
    results = calculate({"jobs":jobs}) if jobs else []
    rows = direct + [(*key,json.dumps(value,allow_nan=False))
                     for key,value in zip(keys,results,strict=True)
                     if previous.get(key[:3]) != (*key[3:],value)]
    if rows:
        with connection() as db:
            db.executemany("""INSERT INTO session_outcomes VALUES(?,?,?,?,?,?)
                ON CONFLICT(session,code,horizon) DO UPDATE SET entry_day=excluded.entry_day,
                  exit_day=excluded.exit_day, result=excluded.result
                WHERE json_extract(result,'$.state') NOT IN ('done','late')""",rows)
    return len(rows)


def publish(now):
    global status
    with connection() as db:
        init(db)
        stamp = db.execute("SELECT max(session) FROM daily_yahoo WHERE code='IHSG' AND session<=?",(cutoff(now),)).fetchone()[0]
        if stamp is None or now + WIB - stamp >= 7 * history.DAY:
            status = "Menunggu arsip IHSG terbaru"
            return
        exists = db.execute("SELECT 1 FROM session_plans WHERE session=?",(stamp,)).fetchone()
        radar_ready = db.execute("SELECT 1 FROM session_radar WHERE session=?",(stamp,)).fetchone()
        if exists and radar_ready:
            status = "Rencana sesi acuan sudah tercatat"
            return
        master = issuers.latest(db)[3]
        aligned = sum(code in master for (code,) in db.execute(
            "SELECT code FROM daily_yahoo WHERE session=? AND code!='IHSG'",(stamp,)))
    day, second = divmod(now + WIB, history.DAY)
    if (day + 3) % 7 < 5 and OPEN <= second < 985 * 60:
        status = "Menunggu data penutupan sesi"
        return
    if not master or aligned / len(master) < .7:
        status = "Menunggu minimal 70% master selaras dengan sesi IHSG"
        return
    source = json.loads(history.lab_snapshot().body)
    if source["index"][-1][0] != stamp:
        return
    plan = calculate({"source":source})
    published = int(time.time())
    with connection() as db:
        radar = plan.pop("radar")
        db.execute("""INSERT INTO session_radar VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET
            session=excluded.session,captured=excluded.captured,payload=excluded.payload
            WHERE excluded.session>session_radar.session""",
            (stamp,published,json.dumps(dict(base=plan["base"],eligible=plan["eligible"],scope=plan["scope"],groups=radar))))
        result = db.execute("INSERT OR IGNORE INTO session_plans VALUES(?,?,?)",
                            (stamp,published,json.dumps(plan,allow_nan=False)))
    status = "Rencana sesi telah tercatat"
    return result.rowcount, 1


def run_once():
    if history.lock.locked():
        return
    now = int(time.time())
    try:
        changed = settle(now)
        plan_count, radar_count = publish(now) or (0,0)
        paper_sessions = paper_compare.update(cutoff(now))
    except Exception:
        entry = job_history.start("journal","server",now)
        job_history.finish(entry,"failed","Pemeriksaan jurnal gagal. Periksa log server.")
        raise
    if changed or plan_count or radar_count or paper_sessions:
        entry = job_history.start("journal","server",now)
        job_history.finish(entry,"done",
            f"{plan_count} rencana tercatat · {radar_count} radar diperbarui · {changed} hasil jurnal berubah."
            + (f" · {paper_sessions} sesi paper trading TP/SL diproses." if paper_sessions else ""),
            processed=changed, imported=plan_count)


async def scheduler():
    global status
    while True:
        try:
            await asyncio.to_thread(run_once)
        except Exception:
            status = "Pemeriksaan jurnal gagal. Periksa log server."
            logging.getLogger(__name__).exception("Session journal update failed")
        await asyncio.sleep(120)


def date_of(stamp):
    return time.strftime("%Y-%m-%d",time.gmtime(stamp))


@router.get("/api/session-plans")
def plans():
    return read_plans()

def read_plans(limit=30):
    with connection() as db:
        init(db)
        records = db.execute("SELECT session,published,plan FROM session_plans ORDER BY session DESC LIMIT ?",(limit,)).fetchall()
        if not records:
            return {"status":status,"plans":[]}
        rows = db.execute("""SELECT session,code,horizon,entry_day,exit_day,result FROM session_outcomes
            WHERE session>=? ORDER BY session DESC,horizon""",(records[-1][0],)).fetchall()
    outcomes = {}
    for stamp,code,h,entry,exit,raw in rows:
        outcomes.setdefault(stamp,{}).setdefault(code,{})[h] = dict(
            **json.loads(raw),entry_day=date_of(entry),exit_day=date_of(exit))
    return {"status":status,"plans":[dict(date=date_of(stamp),published=published,
        plan=json.loads(raw),outcomes=outcomes.get(stamp,{})) for stamp,published,raw in records]}


@router.get("/api/daily-radar")
def daily_radar():
    with connection() as db:
        init(db)
        row = db.execute("SELECT captured,payload FROM session_radar WHERE id=1").fetchone()
    return {"status":status,"radar":dict(captured=row[0],**json.loads(row[1])) if row else None}
