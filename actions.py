"""Read-only Yahoo cross-check against local prices; never adjust bars here."""
import json
import logging
import math
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib3.exceptions import HTTPError as TransportError
from feed import request_chart, normalize, WIB
from storage import connection

DAY = 86400
ROOT = Path(__file__).parent


def init_actions(db):
    db.execute("""CREATE TABLE IF NOT EXISTS action_checks(
        code TEXT PRIMARY KEY, first INTEGER, last INTEGER, checked INTEGER,
        note TEXT, events TEXT)""")
    db.execute("""CREATE TABLE IF NOT EXISTS yahoo_entry_actions (
        code TEXT, session INTEGER, kind TEXT, observed INTEGER,
        PRIMARY KEY(code,session,kind)) WITHOUT ROWID""")


def yahoo_entry_events(chart, first, end):
    groups = chart.get("events") or {}
    if not isinstance(groups, dict):
        return
    for kind in ("splits", "dividends"):
        events = groups.get(kind)
        if not isinstance(events, dict):
            continue
        for event in events.values():
            stamp = event.get("date") if isinstance(event, dict) else None
            if isinstance(stamp, int):
                session = (stamp + WIB) // DAY * DAY
                if first <= session < end:
                    yield session, kind


def entry_actions(db, codes, *, retrospective=False):
    """Positive event evidence from Yahoo and published exchange disclosures."""
    result = {}

    def add(code, session, kind, known, source=None):
        if code not in codes:
            return
        events = result.setdefault(code, {})
        key = (session, kind)
        previous = events.get(key)
        if previous and not source and previous.get("knownAt", 0) <= (known or 0):
            return
        events[key] = dict(date=session, kind=kind)
        if known is not None:
            events[key]["knownAt"] = known
        if source is not None:
            events[key]["source"] = source

    for code, checked, raw in db.execute("""SELECT code, checked, events
        FROM action_checks WHERE note IN ('', 'Perlu cek ulang')"""):
        for session, kind, _ in json.loads(raw):
            add(code, session, kind, None if retrospective else checked)
    for code, session, kind, observed in db.execute("SELECT * FROM yahoo_entry_actions"):
        add(code, session, kind, None if retrospective else observed)

    for path in (ROOT / "data" / "corporate-actions.json", ROOT / ".local" / "corporate-actions.json"):
        if not path.is_file():
            continue
        try:
            rows = json.loads(path.read_text(encoding="utf-8-sig"))
            events = []
            for row in rows:
                code, kind, source = row["code"], row["kind"], row["source"]
                published = datetime.fromisoformat(row["publishedAt"])
                url = urlsplit(source)
                if (not re.fullmatch(r"[A-Z]{4}", code) or kind not in ("rights", "splits", "dividends") or
                        published.utcoffset() is None or url.scheme != "https" or not url.hostname):
                    raise ValueError("Data aksi korporasi tidak valid")
                day = date.fromisoformat(row["exDate"])
                session = int(datetime(day.year, day.month, day.day, tzinfo=timezone.utc).timestamp())
                events.append((code, session, kind, int(published.timestamp()), source))
        except (OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError):
            logging.getLogger(__name__).warning("Jadwal aksi korporasi di %s tidak bisa dibaca", path)
            continue
        for event in events:
            add(*event)
    return {code: sorted(events.values(), key=lambda e: (not bool(e.get("source")), -e["date"]))
            for code, events in result.items()}


def inspect_chart(chart, prices, now):
    source = {b['time']//DAY*DAY: b['close'] for b in normalize(chart, now, multi=True)}
    mismatch = sum(not math.isclose(price, source.get(t, -1), rel_tol=1e-5)
                   for t, price in prices.items())
    events = []
    data = chart.get('events') or {}
    for kind in ('splits', 'dividends'):
        for item in data.get(kind, {}).values():
            date = (item['date'] + WIB)//DAY*DAY
            value = item['numerator']/item['denominator'] if kind == 'splits' else item['amount']
            if not (math.isfinite(value) and value > 0 and min(prices) <= date <= max(prices)):
                raise ValueError('invalid action')
            events.append([date, kind, value])
    return (f'{mismatch} penutupan berbeda/hilang' if mismatch else ''), sorted(events)


def audit():
    from issuers import universe
    master = universe()
    with connection() as db:
        init_actions(db)
        market = {}
        for code, t, close in db.execute('SELECT code,session,close FROM daily_yahoo'):
            if code in master:
                market.setdefault(code, {})[t] = close
    stop = threading.Event()
    def check(code):
        prices = market[code]
        a, b = min(prices), max(prices)
        events = []
        try:
            if stop.is_set():
                return None
            chart = request_chart(code, f'period1={a-WIB}&period2={b+DAY-WIB}&interval=1d&events=div%2Csplits')
            note, events = inspect_chart(chart, prices, time.time())
        except HTTPError as e:
            if e.code == 429:
                stop.set()
            note = f'HTTP {e.code}'
        except (OSError, TransportError, ArithmeticError, KeyError, TypeError, IndexError, ValueError):
            note = 'Tidak terverifikasi'
        return code, a, b, int(time.time()), note, json.dumps(events)
    counts = Counter()
    with ThreadPoolExecutor(max_workers=4) as pool:
        for row in pool.map(check, market):
            if row is None:
                continue
            with connection() as db:
                db.execute('INSERT OR REPLACE INTO action_checks VALUES(?,?,?,?,?,?)', row)
            counts[row[4] or 'OK'] += 1
            counts.update(e[1] for e in json.loads(row[5]))
    print(len(market), counts)


if __name__ == '__main__':
    audit()
