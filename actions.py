"""Read-only Yahoo cross-check against local prices; never adjust bars here."""
import json
import math
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError
from urllib3.exceptions import HTTPError as TransportError
from feed import request_chart, normalize, WIB
from storage import connection

DAY = 86400


def init_actions(db):
    db.execute("""CREATE TABLE IF NOT EXISTS action_checks(
        code TEXT PRIMARY KEY, first INTEGER, last INTEGER, checked INTEGER,
        note TEXT, events TEXT)""")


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
