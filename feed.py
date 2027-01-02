"""Yahoo chart adapter. UTC on the wire, WIB wall time for existing CSV charts."""
import asyncio
from storage import save
import json
import math
import re
import time
from threading import Lock
import urllib3
pool = urllib3.PoolManager(maxsize=4, block=True, retries=False, timeout=7)
from urllib.error import HTTPError
from urllib.parse import quote

from fastapi import APIRouter, HTTPException

router = APIRouter()
cache = {}
gate = asyncio.Semaphore(4)
WIB = 7 * 3600


def normalize(result, now, multi=False):
    if not result.get("timestamp"):
        raise ValueError("Tanpa timestamp")
    quote = result["indicators"]["quote"][0]
    bars = {}
    for i, stamp in enumerate(result["timestamp"]):
        minute = stamp // 60 * 60
        if stamp != minute or minute + 60 > now:
            continue
        values = [quote[key][i] for key in ("open", "high", "low", "close", "volume")]
        if not all(isinstance(x, (float, int)) and math.isfinite(x) for x in values):
            continue
        o, h, l, c, v = values
        if not 0 < l <= min(o, c) <= max(o, c) <= h or v < 0:
            continue
        bars[minute] = dict(time=minute + WIB, open=o, high=h, low=l, close=c, volume=v)
    if not bars:
        raise ValueError("Belum ada candle lengkap")
    last = max(bars)
    return [bars[t] for t in sorted(bars) if multi or (t + WIB)//86400 == (last + WIB)//86400]


_yahoo_lock = Lock()
_yahoo_activity = dict(requests=0, errors=0, last=None, last_success=None, last_error=None)


def yahoo_activity():
    with _yahoo_lock:
        return _yahoo_activity.copy()


def record_yahoo(start, error=None):
    with _yahoo_lock:
        checked = time.time()
        sample = dict(at=checked, ms=round((time.monotonic()-start)*1000), error=error)
        _yahoo_activity['requests'] += 1
        _yahoo_activity['last'] = sample
        if error:
            _yahoo_activity['errors'] += 1
            _yahoo_activity['last_error'] = sample
        else:
            _yahoo_activity['last_success'] = checked


def request_chart(code, query):
    return request_symbol("^JKSE" if code == "IHSG" else code + ".JK", query)


def request_symbol(symbol, query):
    start = time.monotonic()
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{quote(symbol, safe='')}?{query}"
    try:
        response = pool.request("GET", url, headers={"User-Agent":"Mozilla/5.0 SahamLens/0.6"})
        if response.status != 200:
            raise HTTPError(url, response.status, "Chart", {}, None)
        result = json.loads(response.data)["chart"]["result"][0]
        if result["meta"]["symbol"].upper() != symbol.upper():
            raise ValueError("Simbol berbeda")
    except HTTPError as exc:
        record_yahoo(start, f"HTTP {exc.code}")
        raise
    except (OSError, urllib3.exceptions.HTTPError):
        record_yahoo(start, "Koneksi gagal")
        raise
    except (ValueError, IndexError, KeyError, TypeError, AttributeError):
        record_yahoo(start, "Respons tidak valid")
        raise
    record_yahoo(start)
    return result


def fetch(code):
    try:
        result = request_chart(code, "range=1d&interval=1m")
        bars = normalize(result, time.time())
        save("Yahoo",{code:bars})
        return bars
    except HTTPError as exc:
        if exc.code != 404:
            raise
        reason = "HTTP 404"
    except (ValueError, IndexError, KeyError, TypeError):
        reason = "Tanpa candle 1m"
    if code == "IHSG":
        return reason
    daily = request_chart(code, "range=1mo&interval=1d")
    prices = daily["indicators"]["quote"][0].get("close", [])
    for stamp, price in reversed(list(zip(daily.get("timestamp", []), prices))):
        if price and price > 0 and math.isfinite(price) and stamp <= time.time():
            return dict(time=stamp + WIB, price=price, reason=reason)
    stamp = daily["meta"].get("regularMarketTime")
    price = daily["meta"].get("regularMarketPrice")
    if stamp and stamp <= time.time() and price and price > 0 and math.isfinite(price):
        return dict(time=stamp+WIB,price=price,reason="Arsip terakhir · tanpa candle")
    return "Tidak ada harga 1m atau harian"


async def cached(code):
    async with gate:
        if code in cache and cache[code][0] > time.monotonic():
            return cache[code][1]
        try:
            value = await asyncio.to_thread(fetch, code)
        except HTTPError as exc:
            value = f"HTTP {exc.code}"
        except (OSError, urllib3.exceptions.HTTPError):
            value = "Koneksi gagal"
        except (ValueError, KeyError, IndexError, TypeError):
            value = "Harga tidak tersedia"
        if len(cache) >= 1100 and code not in cache:
            cache.pop(next(iter(cache)))
        ttl = 120 if isinstance(value,str) else 45
        if isinstance(value,list) and time.time() - (value[-1]["time"]-WIB)>3600:
            ttl = 300
        cache[code] = (time.monotonic()+ttl,value)
        return value


@router.get("/api/market")
async def market(symbols: str):
    codes = list(dict.fromkeys(symbols.upper().split(",")))
    if len(codes)>24 or not all(re.fullmatch("[A-Z]{4}", c) and c!="IHSG" for c in codes):
        raise HTTPException(422, "Gunakan 1–24 kode saham empat huruf, dipisah koma.")
    codes.append("IHSG")
    data = dict(zip(codes, await asyncio.gather(*(cached(c) for c in codes))))
    errors = {k:v for k,v in data.items() if isinstance(v,str)}
    stocks = {k:v for k,v in data.items() if k!="IHSG" and isinstance(v,list)}
    daily = {k:v for k,v in data.items() if isinstance(v,dict)}
    return dict(stocks=stocks, daily=daily, index=data["IHSG"] if isinstance(data["IHSG"],list) else [],
                errors=errors, checked=int(time.time()))

from issuers import universe, router as issuer_router
router.include_router(issuer_router)

