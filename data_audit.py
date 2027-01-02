"""Checks against the terminal's own IDX master, IHSG sessions and Yahoo archive."""
import json
import math

import history
import issuers
import virtual


def valid(row):
    _, opened, high, low, close, volume = row
    return (all(isinstance(x, (int,float)) and math.isfinite(x) for x in row[1:])
            and 0 < low <= min(opened, close) <= max(opened, close) <= high and volume >= 0)


def inspect(db):
    stamp, source, _, master = issuers.latest(db)
    last = virtual.latest(db)
    dates = [t for (t,) in db.execute("""
        SELECT session FROM daily_yahoo WHERE code='IHSG' AND session<=?
        ORDER BY session DESC LIMIT 21
    """, (last,))]
    window = set(dates)
    bounds = {k:(first,end) for k,first,end in db.execute(
        "SELECT code,min(session),max(session) FROM daily_yahoo WHERE session<=? GROUP BY code",(last,))}
    checks = dict(db.execute("SELECT code,note FROM daily_checks"))
    verified = {k for k,lo,hi in db.execute("SELECT code,first,last FROM action_checks WHERE note=''")
                if bounds.get(k)==(lo,hi)}
    recent = {}
    if dates:
        for key,*bar in db.execute("""
            SELECT code,session,open,high,low,close,volume FROM daily_yahoo WHERE session BETWEEN ? AND ?
        """, (dates[-1],dates[0])):
            if bar[0] in window:
                recent.setdefault(key,{})[bar[0]]=bar
    codes = sorted(set(master) | (set(bounds)-{"IHSG"}))
    rows = []
    for code in codes:
        first,end = bounds.get(code,(None,None))
        bars = recent.get(code,{})
        expected = {d for d in window if first is not None and d>=first}
        gap = len(expected-bars.keys())
        invalid = sum(not valid(bar) for bar in bars.values())
        checked = code in verified
        board = master.get(code,{}).get("board")
        last_ok = last in bars and valid(bars[last]) and bars[last][5]>0
        complete = len(dates)==21 and len(bars)==21 and not invalid and last_ok
        rows.append(dict(code=code, board=board, in_master=code in master, last=end,
                         count=len(bars), missing=gap, invalid=invalid,
                         scanner_data=complete and code in master and board!="Pemantauan Khusus",
                         aligned=last_ok, verified=checked, note=checks.get(code) or None))
    paper_row = db.execute("SELECT payload FROM paper_snapshot WHERE id=1").fetchone()
    paper = json.loads(paper_row[0]) if paper_row else None
    return dict(master=dict(stamp=stamp,source=source,total=len(master)), dates=dates,
                index_invalid=sum(not valid(bar) for bar in recent.get("IHSG",{}).values()),
                syncing=history.lock.locked(), rows=rows,
                paper=dict(status=virtual.message,last=paper.get("last") if paper else None,
                           sessions=paper.get("sessions") if paper else None,
                           strategies=[dict(name=a["name"],dip=a["dip"],width=a["width"],
                               equity=a["equity"],closed=a["closed"],drawdown=a["dd"])
                               for a in paper["accounts"]] if paper else []))
