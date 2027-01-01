"""Yahoo chart adapter. UTC on the wire, WIB wall time for existing CSV charts."""
import asyncio
import json
import math
import re
import time
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from fastapi import APIRouter, HTTPException

router = APIRouter()
cache = {}
gate = asyncio.Semaphore(4)
WIB = 7 * 3600


def normalize(result, now):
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
    return [bars[t] for t in sorted(bars) if (t + WIB)//86400 == (last + WIB)//86400]


def fetch(code):
    symbol = "%5EJKSE" if code == "IHSG" else code + ".JK"
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1d&interval=1m"
    req = Request(url, headers={"User-Agent": "Mozilla/5.0 SahamLens/0.4"})
    with urlopen(req, timeout=7) as response:
        result = json.load(response)["chart"]["result"][0]
    if result["meta"]["symbol"].upper() != ("^JKSE" if code == "IHSG" else symbol):
        raise ValueError("Simbol berbeda")
    return normalize(result, time.time())


async def cached(code):
    async with gate:
        if code in cache and cache[code][0] > time.monotonic():
            return cache[code][1]
        try:
            value = await asyncio.to_thread(fetch, code)
        except HTTPError as exc:
            value = f"HTTP {exc.code}"
        except (OSError, ValueError, KeyError, IndexError, TypeError):
            value = "Data tidak tersedia"
        if len(cache) >= 128:
            cache.pop(next(iter(cache)))
        cache[code] = (time.monotonic() + (120 if isinstance(value, str) else 45), value)
        return value


@router.get("/api/market")
async def market(symbols: str):
    codes = list(dict.fromkeys(symbols.upper().split(",")))
    if len(codes) > 12 or not all(re.fullmatch("[A-Z]{4}", c) and c != "IHSG" for c in codes):
        raise HTTPException(422, "Gunakan 1–12 kode saham empat huruf, dipisah koma.")
    codes.append("IHSG")
    data = dict(zip(codes, await asyncio.gather(*(cached(c) for c in codes))))
    errors = {k:v for k,v in data.items() if isinstance(v,str)}
    stocks = {k:v for k,v in data.items() if k != "IHSG" and isinstance(v,list)}
    if not stocks:
        raise HTTPException(503, "Feed tidak tersedia. " + next(iter(errors.values())))
    return dict(stocks=stocks, index=data["IHSG"] if "IHSG" not in errors else [],
                errors=errors, checked=int(time.time()))

@router.get("/api/universe")
def universe():
    """Read only the instrument identifiers and labels from the user's data file."""
    import csv
    import os
    from pathlib import Path

    path = Path(os.getenv("IDX_LIST", r"C:\xampp\htdocs\SahamLens\sahamlens\all.csv"))
    try:
        with path.open(encoding="utf-8-sig", newline="") as file:
            items = {row["code"]: {"name": row["name"], "board": row["listing_board"]}
                     for row in csv.DictReader(file) if re.fullmatch("[A-Z]{4}", row["code"])}
        if not items:
            raise ValueError
        return items
    except (OSError, KeyError, TypeError, ValueError, csv.Error):
        raise HTTPException(422, "Periksa IDX_LIST. Kolom wajib code,name,listing_board.")
