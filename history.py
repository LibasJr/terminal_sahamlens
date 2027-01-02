"""Daily Yahoo history, independent of the minute archive."""
import json
from actions import entry_actions, init_actions, yahoo_entry_events
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError

from fastapi import APIRouter, HTTPException, Request
from urllib3.exceptions import HTTPError as TransportError
from feed import WIB, normalize, request_chart
from storage import connection
from issuers import universe

router = APIRouter()
lock = threading.Lock()
state = dict(done=0, total=0, message="")
DAY = 86400
AUTO_HOUR = 17
AUTO_INTERVAL = 60
auto_attempted = None


def next_auto_sync(now, attempted):
    """First polling window, based on the weekday rule used by the scheduler."""
    candidate = now.replace(hour=AUTO_HOUR, minute=0, second=0, microsecond=0)
    while candidate.weekday() >= 5 or candidate.date() == attempted:
        candidate = (candidate + timedelta(days=1))
    return max(candidate, now)



def init():
    with connection() as db:
        init_actions(db)
        db.execute("""CREATE TABLE IF NOT EXISTS daily_yahoo(
          code TEXT, session INTEGER, open REAL, high REAL, low REAL, close REAL,
          volume REAL, PRIMARY KEY(code,session)) WITHOUT ROWID""")
        db.execute("""CREATE TABLE IF NOT EXISTS daily_checks(
          code TEXT PRIMARY KEY, stamp INTEGER, note TEXT)""")


def fetch(code, last, now, events=None):
    # WIB wall-clock midnight. Exclude today's candle until 16:25 WIB.
    end = ((now + WIB - (16*3600 + 25*60)) // DAY + 1)*DAY
    start = last - 7*DAY if last else end - 730*DAY
    def query(first):
        return request_chart(code, f"period1={first-WIB}&period2={end-WIB}&interval=1d&events=div%2Csplits")
    chart = query(start)
    if last and (chart.get("events") or {}).get("splits"):
        with connection() as db:
            start = db.execute("SELECT min(session) FROM daily_yahoo WHERE code=?",(code,)).fetchone()[0]
        chart = query(start)
    rows = {}
    for b in normalize(chart,now,multi=True):
        day = b['time']//DAY*DAY
        if start <= day < end and datetime.fromtimestamp(day,timezone.utc).weekday()<5:
            rows[day] = (code,day,b['open'],b['high'],b['low'],b['close'],b['volume'])
    if not rows or (last and max(rows)<last):
        raise ValueError('no recent candle')
    if events is not None and code != "IHSG":
        events.extend((code, session, kind, now)
                      for session, kind in yahoo_entry_events(chart, start, end))
    return list(rows.values())


def sync(codes, now, source="manual"):
    from job_history import start as start_run, finish
    job_id = start_run("prices",source)
    state.update(done=0, total=len(codes), message='Menyiapkan sinkronisasi',
                 started_at=now, finished_at=None, source=source, failures=0)
    outcome = "done"
    try:
        sync_archive(codes, now)
        if state["failures"]:
            outcome = "partial"
    except Exception:
        outcome = "failed"
        state['message'] = 'Pembaruan terhenti'
        raise
    finally:
        state['finished_at'] = int(time.time())
        finish(job_id,outcome,state["message"],processed=state["done"],failed=state["failures"])


def sync_archive(codes, now):
    init()
    with connection() as db:
        latest = dict(db.execute('SELECT code,max(session) FROM daily_yahoo GROUP BY code'))
    stop = threading.Event()
    def load(code):
        if stop.is_set():
            return code, [], [], 'Batas Yahoo'
        try:
            events = []
            return code, fetch(code,latest.get(code),now,events), events, ''
        except HTTPError as exc:
            if exc.code == 429:
                stop.set()
            return code, [], [], f'HTTP {exc.code}'
        except (TransportError,OSError):
            return code, [], [], 'Jaringan'
        except (TypeError,ValueError,KeyError,IndexError,OverflowError):
            return code, [], [], 'Data tidak valid atau kosong'
    state.update(done=0,total=len(codes),message='Mengunduh')
    with ThreadPoolExecutor(max_workers=4) as workers:
        for code, rows, events, note in workers.map(load,codes):
            with connection() as db:
                db.executemany("""INSERT INTO daily_yahoo VALUES(?,?,?,?,?,?,?)
                  ON CONFLICT(code,session) DO UPDATE SET open=excluded.open,high=excluded.high,
                  low=excluded.low,close=excluded.close,volume=excluded.volume""",rows)
                if rows:
                    db.execute("UPDATE action_checks SET note='Perlu cek ulang' WHERE code=?", (code,))
                db.executemany("INSERT OR IGNORE INTO yahoo_entry_actions VALUES(?,?,?,?)", events)
                db.execute('INSERT OR REPLACE INTO daily_checks VALUES(?,?,?)',(code,now,note))
            state['done'] += 1
            state['failures'] += bool(note)
    state['message'] = 'Batas Yahoo tercapai' if stop.is_set() else 'Selesai'


def job(codes):
    try:
        sync(codes,int(time.time()))
    except Exception:
        state['message'] = 'Pembaruan terhenti; periksa log server'
        raise
    finally:
        lock.release()


@router.post('/api/history')
def start(request:Request):
    if request.headers.get('x-sahamlens')!='history' or request.headers.get('sec-fetch-site','same-origin')!='same-origin':
        raise HTTPException(403,'Gunakan terminal lokal')
    codes = ['IHSG',*universe()]
    if not lock.acquire(False):
        raise HTTPException(409,'Masih berjalan')
    threading.Thread(target=job,args=(codes,)).start()
    return {'total':len(codes)}


@router.get('/api/history')
def status():
    init()
    with connection() as db:
        rows = db.execute('SELECT code,count(*),max(session) FROM daily_yahoo GROUP BY code').fetchall()
        errors = dict(db.execute("SELECT code,note FROM daily_checks WHERE note!=''"))
    index = next((t for c,n,t in rows if c=='IHSG'),None)
    stocks = [(n,t) for c,n,t in rows if c!='IHSG']
    return dict(state,running=lock.locked(), errors=errors, stocks=len(stocks), bars=sum(n for n,t in stocks),
                aligned=sum(t==index for n,t in stocks), session=time.strftime('%Y-%m-%d',time.gmtime(index)) if index else None)


@router.get('/api/history-lab')
def lab_snapshot():
    from fastapi.responses import JSONResponse
    from issuers import latest
    init()
    end = ((int(time.time()) + WIB - 985*60) // DAY + 1)*DAY
    with connection() as db:
        db.execute('BEGIN')
        master = latest(db)[3]
        if not master:
            raise HTTPException(422, 'Impor master emiten terlebih dahulu.')
        if lock.locked():
            raise HTTPException(409, 'Tunggu pembaruan riwayat selesai.')
        series = {}
        for code, *bar in db.execute("""SELECT code,session,open,high,low,close,volume
            FROM daily_yahoo WHERE session < ? ORDER BY code,session""", (end,)):
            if code == 'IHSG' or code in master:
                series.setdefault(code, []).append(bar)
        actions = {code: json.loads(events) for code, first, last, events in db.execute(
            "SELECT code, first, last, events FROM action_checks WHERE note='' ")
            if code in series and series[code][0][0] == first and series[code][-1][0] == last}
        entry_events = entry_actions(db, series, retrospective=True)
    index = series.pop('IHSG', [])
    if len(index) < 26 or not series:
        raise HTTPException(422, 'Riwayat saham atau IHSG belum cukup. Perbarui riwayat.')
    return JSONResponse(dict(index=index, actions=actions, entryActions=entry_events, series=series, master=len(master), boards={k:v.get("board") for k,v in master.items()}),
                        headers={'Cache-Control':'no-store'})


@router.get('/api/history/{code}')
def candles(code:str):
    init()
    with connection() as db:
        rows = db.execute('SELECT session,open,high,low,close,volume FROM daily_yahoo WHERE code=? ORDER BY session',(code,)).fetchall()
    return [dict(zip(('time','open','high','low','close','volume'),r)) for r in rows]


if __name__=='__main__':
    sync(['IHSG',*universe()],int(time.time()))
    print(status())
