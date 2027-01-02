"""Persist the paired 2027 paper accounts on the same frozen session plans."""
import json
from pathlib import Path
import subprocess

from storage import connection

START = 1798761600
END = 1830297600


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS paper_exit_snapshot (
        id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)""")


def read(db):
    row = db.execute("SELECT payload FROM paper_exit_snapshot WHERE id=1").fetchone()
    return json.loads(row[0]) if row else None


def update(cutoff):
    from session_journal import init as init_journal

    with connection() as db:
        init_journal(db)
        init(db)
        db.execute("BEGIN")
        dates = [stamp for (stamp,) in db.execute(
            "SELECT session FROM daily_yahoo WHERE code='IHSG' AND session<=? ORDER BY session",
            (cutoff,))]
        if not dates or dates[-1] < START:
            return 0

        row = db.execute("SELECT payload FROM paper_exit_snapshot WHERE id=1").fetchone()
        saved = row[0] if row else None
        state = json.loads(saved)["state"] if saved else None
        last = state["last"] if state else 0
        if last >= dates[-1]:
            return 0
        start_at = next(i for i, stamp in enumerate(dates) if stamp >= START and stamp > last)
        pending = state["pending"] if state else None
        if dates[start_at] >= END and not pending:
            return 0
        calendar = dates[max(0, start_at - 1):]
        plans = {stamp: dict(json.loads(raw), published=published)
                 for stamp, published, raw in db.execute(
                     "SELECT session,published,plan FROM session_plans WHERE session>=? AND session<?",
                     (calendar[0], calendar[-1]))}
        codes = {p["code"] for plan in plans.values() for p in plan["picks"]}
        if pending:
            codes.update(p["code"] for p in pending["positions"])
        window = min(calendar[0], pending["entryDate"] if pending else calendar[0])
        series, splits = {}, {}
        for code in codes:
            series[code] = [dict(zip(("time", "open", "high", "low", "close", "volume"), bar))
                            for bar in db.execute("""SELECT session,open,high,low,close,volume
                            FROM daily_yahoo WHERE code=? AND session<=? AND
                            (session>=? OR session IN (
                                SELECT session FROM daily_yahoo WHERE code=? AND session<?
                                ORDER BY session DESC LIMIT 15)) ORDER BY session""",
                                                  (code, cutoff, window, code, window))]
            actions = db.execute("""SELECT events FROM action_checks WHERE code=?
                                    AND note IN ('', 'Perlu cek ulang')""", (code,)).fetchone()
            if actions:
                splits[code] = [date for date, kind, _ in json.loads(actions[0]) if kind == "splits"]

    result = subprocess.run(
        ["node", "run-paper-exit.mjs"], cwd=Path(__file__).parent,
        input=json.dumps(dict(state=state, calendar=calendar, plans=plans, series=series, splits=splits),
                         allow_nan=False), encoding="utf-8", capture_output=True, timeout=60, check=True)
    payload = json.loads(result.stdout)
    serialized = json.dumps(payload, allow_nan=False)
    if serialized == saved:
        return 0
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        current = db.execute("SELECT payload FROM paper_exit_snapshot WHERE id=1").fetchone()
        if (current[0] if current else None) != saved:
            return 0
        db.execute("""INSERT INTO paper_exit_snapshot VALUES(1,?)
                      ON CONFLICT(id) DO UPDATE SET payload=excluded.payload""", (serialized,))
    return len(payload["state"]["curve"]) - (len(state["curve"]) if state else 0)
