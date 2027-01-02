import csv
import json
import math
import os
import re
import time
from datetime import date, datetime, timezone, timedelta
from pathlib import Path

from fastapi import APIRouter, HTTPException
from urllib.error import HTTPError
from urllib3.exceptions import HTTPError as TransportError
from feed import pool, request_chart, normalize

router = APIRouter()
cache = {}
fields = ["TotalRevenue","NetIncome","StockholdersEquity","TotalAssets","BasicEPS","OperatingCashFlow","OrdinarySharesNumber"]


def annual(code, *, strict=False):
    symbol = code + ".JK"
    url = (f"https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{symbol}"
           f"?symbol={symbol}&type=" + ",".join("annual"+x for x in fields)
           + f"&period1={int(time.time())-6*366*86400}&period2={int(time.time())}")
    r = pool.request("GET", url, headers={"User-Agent":"Mozilla/5.0 SahamLens/0.8"})
    if r.status == 429:
        raise HTTPException(429, "Batas Yahoo tercapai. Coba lagi nanti.")
    if r.status != 200:
        if strict and r.status not in (404, 422):
            raise HTTPException(502, f"Yahoo Finance mengembalikan HTTP {r.status}.")
        return []
    years = {}
    for col in json.loads(r.data)["timeseries"]["result"]:
        if symbol not in col["meta"]["symbol"]:
            continue
        for field in fields:
            for item in col.get("annual"+field, []):
                value = item["reportedValue"].get("raw")
                end = item["asOfDate"]
                if item.get("periodType")!="12M" or not isinstance(value,(int,float)) or not math.isfinite(value):
                    continue
                currency = item.get("currencyCode")
                if currency:
                    years.setdefault((end,currency),dict(end=end,currency=currency))[field]=value
    return [years[k] for k in sorted(years,reverse=True)][:5]


def bank(code):
    root = Path(os.getenv("SAHAMLENS_DATA") or Path(__file__).resolve().parent / "data")
    path = root/"financials"/"bank-metric-evidence-pilot-2026-08.csv"
    if not path.is_file():
        return []
    with path.open(encoding="utf-8-sig",newline="") as f:
        return [dict(label=x["metric_key"].replace("_PCT","").replace("_"," "),value=x["value"],
                end=x["period_end"],observed=x["observed_date"],title=x["source_title"],url=x["source_url"])
                for x in csv.DictReader(f) if x["ticker"]==code and x["unit"]=="PCT"
                and x["observed_date"]<=date.today().isoformat() and x["source_url"].startswith("https://")]


def actions(chart):
    rows = []
    events = chart.get("events") or {}
    for key, label in [("dividends", "Ex-dividen"), ("splits", "Stock split")]:
        group = events.get(key) if isinstance(events, dict) else None
        if not isinstance(group, dict):
            continue
        for event in group.values():
            try:
                day = datetime.fromtimestamp(event["date"], timezone(timedelta(hours=7)))
                rows.append(dict(date=day.date().isoformat(), kind=label))
            except (KeyError, TypeError, ValueError, OverflowError, OSError):
                continue
    return rows


@router.get("/api/research/{code}")
def research(code:str):
    if not re.fullmatch("[A-Z]{4}",code):
        raise HTTPException(422,"Kode tidak valid")
    if code in cache and cache[code][0]>time.time():
        return cache[code][1]
    out = {"code":code,"annual":[],"bank":[],"daily":[]}
    def daily(k):
        chart = request_chart(k, "range=6mo&interval=1d&events=div%2Csplits")
        bars = normalize(chart, time.time(), multi=True)
        out["events"] = actions(chart)
        return bars

    def latest_annual(k):
        from fundamental_sync import FRESH, snapshot
        observed, rows = snapshot(k)
        return rows if observed and time.time()-observed < FRESH else annual(k)

    for key,fn in [("annual",latest_annual),("bank",bank),("daily",daily)]:
        if code=="IHSG" and key!="daily":
            continue
        try:
            out[key] = fn(code)
        except HTTPError as exc:
            if exc.code==429:
                raise HTTPException(429, "Batas Yahoo tercapai. Coba lagi nanti.")
        except TransportError:
            continue
        except (OSError,ValueError,TypeError,KeyError,IndexError,csv.Error):
            continue
    cache[code]=(time.time()+300,out)
    return out
