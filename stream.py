"""Opt-in Invezgo running trades. No key or subscription in the browser."""
import asyncio
import json
import os
import math
import re
import time
from datetime import datetime, timezone
from fastapi import APIRouter
from storage import save

router=APIRouter()
state={"status":"Belum dikonfigurasi","last":0,"quotes":{},"stocks":{}}
WIB=25200

class Aggregator:
    def __init__(self, start):
        self.start=(int(start+WIB)//60+1)*60
        self.pending={}
        self.seen=set()
        self.quotes={}

    def ingest(self, frame):
        for trade in frame.get("data",[]):
            try:
                key=trade["id"]
                code=trade["code"]
                if trade["board"]!="RG" or not re.fullmatch("[A-Z]{4}",code) or key in self.seen:
                    continue
                stamp=int(datetime.strptime(key[:8]+trade["time"],"%Y%m%d%H%M%S").replace(tzinfo=timezone.utc).timestamp())
                price=float(trade["price"])
                vol=int(trade["lot"])*100
                if stamp<self.start or vol<=0 or not math.isfinite(price) or price<=0:
                    continue
            except (KeyError,TypeError,ValueError,OverflowError):
                continue
            self.seen.add(key)
            minute=stamp//60*60
            bar=self.pending.setdefault((code,minute),dict(time=minute,open=price,high=price,low=price,close=price,volume=0))
            bar.update(high=max(price,bar["high"]),low=min(price,bar["low"]),close=price,volume=bar["volume"]+vol)
            self.quotes[code]={"time":stamp,"price":price}

    def closed(self, now):
        completed={}
        cutoff=int(now+WIB-3)//60*60
        for code,t in list(self.pending):
            if t<cutoff:
                completed.setdefault(code,[]).append(self.pending.pop((code,t)))
        self.start=max(self.start,cutoff)
        if len(self.seen)>100000:
            self.seen.clear()
        return completed

async def worker():
    key=os.getenv("INVEZGO_API_KEY")
    if not key or os.getenv("INVEZGO_ENABLE")!="1":
        return
    from websockets.asyncio.client import connect
    codes=os.getenv("INVEZGO_CODES","BBCA,BBRI,BMRI,TLKM,ASII").upper().replace(" ","").split(",")
    if len(codes)>200 or not all(re.fullmatch("[A-Z]{4}",k) for k in codes):
        state["status"]="Kode tidak valid"
        return
    state["status"]="Menghubungkan"
    try:
        async with connect("wss://api.invezgo.com/ws",additional_headers={"Authorization":"Bearer "+key},open_timeout=12) as ws:
            hello=json.loads(await asyncio.wait_for(ws.recv(),12))
            if hello.get("type")!="connected":
                raise ValueError()
            await ws.send(json.dumps(dict(op="subscribe",channel="trades",codes=codes)))
            reply=json.loads(await asyncio.wait_for(ws.recv(),12))
            if reply.get("type")!="subscribed":
                raise ValueError()
            aggregator=Aggregator(time.time())
            state["status"]="Terhubung"
            last=0
            while True:
                try:
                    frame=json.loads(await asyncio.wait_for(ws.recv(),1))
                    if frame.get("type")=="error":
                        raise ValueError()
                    if frame.get("type")=="trades":
                        aggregator.ingest(frame)
                        state.update(last=time.time(),quotes=aggregator.quotes.copy())
                except asyncio.TimeoutError:
                    pass
                if time.time()-last>=1:
                    last=time.time()
                    bars=aggregator.closed(last)
                    if bars:
                        await asyncio.to_thread(save,"Invezgo",bars)
                        for code, batch in bars.items():
                            day=batch[-1]["time"]//86400
                            state["stocks"][code]=[b for b in state["stocks"].get(code,[])+batch if b["time"]//86400==day]
    except Exception:
        state["status"]="Terputus · periksa akun dan jaringan"

@router.get("/api/stream")
async def status():
    return state

