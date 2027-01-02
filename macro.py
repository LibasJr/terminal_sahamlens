"""Market observations and official releases for the Makro menu."""
import calendar
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
import json
import math
from pathlib import Path
import re
from threading import Lock
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlsplit

from fastapi import APIRouter
from urllib3.exceptions import HTTPError as TransportError

from feed import WIB, pool, request_symbol
from storage import connection

router = APIRouter()
ROOT = Path(__file__).parent
BI = "https://www.bi.go.id/id/statistik/indikator/"
BI_PAGES = {
    "BI_RATE": BI + "BI-Rate.aspx",
    "INFLATION": BI + "data-inflasi.aspx",
    "RESERVES": BI + "indikator-moneter.aspx",
}
MARKET = {
    "IHSG": ("IHSG", "poin", "^JKSE"),
    "USDIDR": ("USD/IDR", "rupiah per USD", "USDIDR=X"),
    "DXY": ("Indeks dolar AS", "indeks", "DX-Y.NYB"),
    "US10Y": ("Yield US Treasury 10Y", "%", "^TNX"),
    "WTI": ("Minyak WTI", "USD/barel", "CL=F"),
    "GOLD": ("Emas berjangka", "USD/troy oz", "GC=F"),
}
DOMESTIC = {
    "BI_RATE": ("BI-Rate", "%", "Keputusan RDG"),
    "INFLATION": ("Inflasi Indonesia", "% YoY", "Bulanan"),
    "GDP": ("Pertumbuhan PDB", "% YoY", "Triwulanan"),
    "RESERVES": ("Cadangan devisa", "USD miliar", "Bulanan"),
    "CURRENT_ACCOUNT": ("Transaksi berjalan", "% PDB", "Triwulanan"),
}
MONTHS = ("Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember").split()
MONTH_NUMBERS = {name.lower(): i for i, name in enumerate(MONTHS, 1)}
MONTH_NUMBERS.update({name.lower(): i for i, name in enumerate(calendar.month_abbr) if name})
DATE_CELL = re.compile(r"(?:(\d{1,2}) )?([A-Za-z]+) (\d{4})")
PERCENT_CELL = re.compile(r"(-?\d+(?:[.,]\d+)?)\s*%")
refresh_lock = Lock()


class Tables(HTMLParser):
    """Collect labeled table cells while keeping nested SharePoint tables separate."""

    def __init__(self, html):
        super().__init__()
        self.tables, self.stack = [], []
        self.feed(html)

    def handle_starttag(self, tag, _):
        if tag == "table":
            self.stack.append({"rows": [], "row": None, "cell": None})
        elif self.stack:
            table = self.stack[-1]
            if tag == "tr":
                if table["row"]:
                    table["rows"].append(table["row"])
                table["row"] = []
            elif tag in ("td", "th"):
                table["cell"] = []

    def handle_data(self, data):
        if self.stack and self.stack[-1]["cell"] is not None:
            self.stack[-1]["cell"].append(data)

    def handle_endtag(self, tag):
        if not self.stack:
            return
        table = self.stack[-1]
        if tag == "table":
            if table["row"]:
                table["rows"].append(table["row"])
            self.tables.append(self.stack.pop()["rows"])
        elif tag in ("td", "th"):
            if table["row"] is not None and table["cell"] is not None:
                table["row"].append(" ".join(" ".join(table["cell"]).split()))
            table["cell"] = None
        elif tag == "tr":
            if table["row"]:
                table["rows"].append(table["row"])
            table["row"] = None


def parse_period(cell):
    match = DATE_CELL.fullmatch(cell)
    if not match:
        return None
    number, name, year = match.groups()
    month = MONTH_NUMBERS.get(name.lower())
    if month:
        try:
            return date(int(year), month, int(number) if number else calendar.monthrange(int(year), month)[1])
        except ValueError:
            return None
    return None


def observation(points, source, url, monthly=False):
    ordered = sorted(dict(points).items(), reverse=True)
    latest, value = ordered[0]
    earlier, previous = ordered[1] if len(ordered) > 1 else (None, None)
    row = dict(value=value, date=latest.isoformat(), previous=previous,
               previousDate=earlier.isoformat() if earlier else None, source=source, url=url)
    if monthly:
        row["period"] = f"{MONTHS[latest.month - 1]} {latest.year}"
        row["previousPeriod"] = f"{MONTHS[earlier.month - 1]} {earlier.year}" if earlier else None
    return row


def parse_bi(key, html, today):
    for rows in Tables(html).tables:
        points = []
        if key == "RESERVES":
            dates = []
            for row in rows:
                labels = [stamp for cell in row if (stamp := parse_period(cell))]
                if len(labels) >= 2:
                    dates = labels
                if dates and any("cadangan devisa (konsep irfcl)" in cell.lower() for cell in row):
                    values = row[-len(dates):]
                    if len(values) == len(dates) and all(re.fullmatch(r"\d{1,3}(?:\.\d{3})+", v) for v in values):
                        points = [(stamp, int(v.replace(".", "")) / 1000) for stamp, v in zip(dates, values)]
                        break
        else:
            label = "bi-rate" if key == "BI_RATE" else "data inflasi"
            if not any(label in cell.lower() for row in rows[:3] for cell in row):
                continue
            for row in rows:
                stamp = next((stamp for cell in row if (stamp := parse_period(cell))), None)
                percentage = next((match for cell in row if (match := PERCENT_CELL.fullmatch(cell))), None)
                if stamp and percentage:
                    points.append((stamp, float(percentage[1].replace(",", "."))))
        usable = [(stamp, value) for stamp, value in points if stamp <= today]
        if usable:
            return observation(usable, "Bank Indonesia", BI_PAGES[key], monthly=key != "BI_RATE")
    return None


def yahoo_close(data, now, symbol):
    meta = data["meta"]
    offset = timezone(timedelta(seconds=int(meta.get("gmtoffset", 0))))
    quotes = data["indicators"]["quote"][0]
    points = []
    for stamp, value in zip(data["timestamp"], quotes["close"]):
        if isinstance(value, (int, float)) and math.isfinite(value) and value > 0 and stamp <= now:
            points.append((datetime.fromtimestamp(stamp, offset).date(), value))
    if not points:
        raise ValueError("Candle makro belum tersedia")
    return observation(points, "Yahoo Finance", yahoo_url(symbol))


def yahoo_url(symbol):
    return "https://finance.yahoo.com/quote/" + quote(symbol, safe="") + "/history/"


def load_market(now):
    rows = {}
    for key, (_, _, symbol) in MARKET.items():
        if key == "IHSG":
            continue
        try:
            rows[key] = yahoo_close(request_symbol(symbol, "range=1mo&interval=1d"), now, symbol)
        except HTTPError as error:
            if error.code == 429:
                break
        except (OSError, TransportError, ValueError, KeyError, TypeError, IndexError, AttributeError, OverflowError):
            continue
    return rows


def load_domestic(now):
    today = datetime.fromtimestamp(now + WIB, timezone.utc).date()

    def fetch(key):
        try:
            response = pool.request("GET", BI_PAGES[key],
                                    headers={"User-Agent": "Mozilla/5.0 Terminal SahamLens"})
            if response.status == 200:
                return parse_bi(key, response.data.decode("utf-8-sig", errors="replace"), today)
        except (OSError, TransportError, ValueError):
            pass
        return None

    with ThreadPoolExecutor(max_workers=3) as workers:
        return {key: row for key, row in zip(BI_PAGES, workers.map(fetch, BI_PAGES)) if row}


def local_ihsg(now):
    today = (now + WIB - 985 * 60) // 86400 * 86400
    with connection() as db:
        rows = db.execute("""SELECT session,close FROM daily_yahoo WHERE code='IHSG' AND session<=?
                             ORDER BY session DESC LIMIT 2""", (today,)).fetchall()
    if rows:
        points = [(datetime.fromtimestamp(stamp, timezone.utc).date(), value) for stamp, value in rows]
        return observation(points, "Arsip Yahoo lokal", yahoo_url("^JKSE"))
    return None


def seeds(today):
    result = {"market": {}, "domestic": {}}
    for path in (ROOT / "data" / "macro-observations.json", ROOT / ".local" / "macro-observations.json"):
        if not path.is_file():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8-sig"))
            for bucket, definitions in (("market", MARKET), ("domestic", DOMESTIC)):
                for key, row in data.get(bucket, {}).items():
                    if key not in definitions or date.fromisoformat(row["date"]) > today:
                        continue
                    url = urlsplit(row["url"])
                    if url.scheme != "https" or not url.hostname or not row["source"] or not math.isfinite(row["value"]):
                        continue
                    previous = row.get("previous")
                    if previous is not None and (not math.isfinite(previous) or
                            date.fromisoformat(row["previousDate"]) >= date.fromisoformat(row["date"])):
                        continue
                    old = result[bucket].get(key)
                    if not old or row["date"] >= old["date"]:
                        result[bucket][key] = {**row, "status": "published"}
        except (OSError, TypeError, ValueError, KeyError, AttributeError):
            continue
    return result


def cached(bucket, now, ttl, load):
    with connection() as db:
        stored = db.execute("SELECT checked,payload FROM macro_cache WHERE bucket=?", (bucket,)).fetchone()
    previous = json.loads(stored[1]) if stored else {}
    if stored and 0 <= now - stored[0] < ttl:
        return stored[0], previous
    fresh = load(now)
    rows = {key: {**row, "status": "cached"} for key, row in previous.items()}
    for key, row in fresh.items():
        if key not in rows or row["date"] >= rows[key]["date"]:
            rows[key] = {**row, "status": "provider"}
    with connection() as db:
        db.execute("""INSERT INTO macro_cache VALUES(?,?,?) ON CONFLICT(bucket) DO UPDATE SET
                      checked=excluded.checked,payload=excluded.payload""", (bucket, now, json.dumps(rows)))
    return now, rows


def present(definitions, seeded, refreshed, domestic=False):
    combined = dict(seeded)
    for key, row in refreshed.items():
        if key not in combined or row["date"] >= combined[key]["date"]:
            combined[key] = row
    result = []
    for key, (label, unit, detail) in definitions.items():
        row = combined.get(key, {})
        previous = row.get("previous")
        change = None
        in_points = (domestic or key == "US10Y") and unit.startswith("%")
        if previous is not None:
            if in_points or key == "RESERVES":
                change = row["value"] - previous
            elif previous > 0:
                change = 100 * (row["value"] / previous - 1)
        change_unit = "pp" if in_points else "miliar USD" if key == "RESERVES" else "%"
        result.append(dict(key=key, label=label, unit=unit, detail=detail, observation=row or None,
                           change=change, changeUnit=change_unit))
    return result


@router.get("/api/macro")
def dashboard():
    now = int(time.time())
    today = datetime.fromtimestamp(now + WIB, timezone.utc).date()
    with refresh_lock:
        with connection() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS macro_cache (
                          bucket TEXT PRIMARY KEY, checked INTEGER NOT NULL, payload TEXT NOT NULL)""")
        with ThreadPoolExecutor(max_workers=2) as workers:
            market_job = workers.submit(cached, "market", now, 900, load_market)
            domestic_job = workers.submit(cached, "domestic", now, 21600, load_domestic)
            market_at, market = market_job.result()
            domestic_at, domestic = domestic_job.result()
    seeded = seeds(today)
    ihsg = local_ihsg(now)
    if ihsg:
        market["IHSG"] = {**ihsg, "status": "archive"}
    market_rows = present(MARKET, seeded["market"], market)
    domestic_rows = present(DOMESTIC, seeded["domestic"], domestic, domestic=True)
    return dict(market=market_rows, domestic=domestic_rows, marketChecked=market_at, domesticChecked=domestic_at)
