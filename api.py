import csv, io, math, re
from datetime import datetime, timezone
from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles

from feed import router, request_chart, normalize
from storage import save, router as library
import time as system_time

from research import router as research_api

import asyncio, os
from contextlib import asynccontextmanager
from issuers import refresh
import virtual
import monitoring
import macro
import fundamental_sync
import session_journal


@asynccontextmanager
async def lifespan(app):
    async def watch():
        while True:
            await asyncio.sleep(21600 if os.getenv("IDX_CSV_URL") else 60)
            await asyncio.to_thread(refresh)
    await asyncio.to_thread(refresh)
    virtual.init()
    app.state.started_at = system_time.time()
    paper = asyncio.create_task(virtual.scheduler())
    app.state.scheduler = paper
    sync = None
    if not virtual.public() and os.getenv("LENS_FUNDAMENTAL_SCHEDULER") != "cron":
        sync = asyncio.create_task(fundamental_sync.scheduler())
    journal = asyncio.create_task(session_journal.scheduler())
    task = asyncio.create_task(watch())
    try:
        yield
    finally:
        paper.cancel()
        task.cancel()
        journal.cancel()
        if sync:
            sync.cancel()
        await asyncio.gather(task,paper,journal,*([sync] if sync else []),return_exceptions=True)


from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

app = FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)

@app.exception_handler(RequestValidationError)
async def validation_error(request,exc):
    # Do not echo credentials, recovery secrets or OTP in validation responses.
    return JSONResponse({'detail':'Periksa isian'},status_code=422)

# Single worker by design. Never trust arbitrary X-Forwarded-For in the app.
from collections import OrderedDict
requests_by_peer=OrderedDict()

def limited(request,path,write):
    if not path.startswith('/api/') or path=='/api/health': return False
    if path in ('/api/virtual/otp','/api/virtual/login','/api/virtual/reset'):
        bucket,limit='auth',12
    elif write:
        bucket,limit='write',24
    else:
        bucket,limit='read',360
    minute=int(system_time.monotonic()//60)
    key=(request.client.host if request.client else 'unknown',bucket,minute)
    requests_by_peer[key]=requests_by_peer.get(key,0)+1
    if len(requests_by_peer)>10000: requests_by_peer.popitem(last=False)
    return requests_by_peer[key]>limit

@app.middleware('http')
async def boundary(request,call_next):
    path=request.url.path
    shared={'/api/bars':'import','/api/import-week':'import','/api/history':'history','/api/issuers':'import','/api/admin/fundamental-history':'import'}
    write=request.method not in ('GET','HEAD')
    denied=not virtual.trusted(request)
    if write and not path.startswith('/api/virtual/'):
        # No public operator role yet: shared datasets are loopback operator only.
        denied |= virtual.public() or path not in shared or request.headers.get('x-sahamlens')!=shared.get(path)
        if not denied:
            from starlette.concurrency import run_in_threadpool
            denied=not (await run_in_threadpool(virtual.status,request))['authenticated']
    if write and path.startswith('/api/virtual/'):
        denied |= request.headers.get('content-type','').split(';')[0].strip()!='application/json'
    if virtual.public() and (path.lower().endswith('.html') and path!='/index.html'):
        denied=True
    if virtual.public() and (path.rstrip('/') in ('/api/library','/api/library/bars','/api/stream') or path=='/SahamLens.html'):
        denied=True
    if not denied and limited(request,path,write):
        response=JSONResponse({'detail':'Tunggu sebelum mencoba kembali'},status_code=429,headers={'Retry-After':'60'})
    elif denied:
        response=JSONResponse({'detail':'Permintaan ditolak'},status_code=403)
    else:
        response=await call_next(request)
    response.headers.update({
        'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'same-origin','X-Frame-Options':'DENY',
        'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
        'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"})
    if virtual.public() and not denied:
        response.headers['Strict-Transport-Security']='max-age=31536000'
    return response

@app.get('/healthz')
@app.get('/api/health')
def health():
    return {'online':True}

from history import router as history_api
app.include_router(virtual.router)
app.include_router(history_api)
app.include_router(monitoring.router)
app.include_router(macro.router)
app.include_router(session_journal.router)
app.include_router(research_api)
app.include_router(router)
app.include_router(library)

@app.post("/api/bars")
async def bars(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data)>2000000:
            raise HTTPException(413,"Maksimum 2 MB")
    result = {}

    try:
        for row in csv.DictReader(io.StringIO(data.decode("utf-8-sig"))):
            code = row["code"].strip().upper()
            if not re.fullmatch("[A-Z]{4}",code):
                raise ValueError
            time = int(datetime.strptime(row["time"],"%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc).timestamp())

            o,h,l,c,v = (float(row[k]) for k in ("open","high","low","close","volume"))
            series = result.setdefault(code,[])
            if not all(map(math.isfinite,(o,h,l,c,v))) or not 0<l<=min(o,c)<=max(o,c)<=h or v<0 or (series and time<=series[-1]["time"]):
                raise ValueError
            series.append(dict(time=time,open=o,high=h,low=l,close=c,volume=v))
        if not result or any(len(s)<21 for s in result.values()):
            raise ValueError
    except (ValueError,TypeError,KeyError,AttributeError,csv.Error,OverflowError):
        raise HTTPException(422,"Periksa format CSV, urutan waktu dan minimal 21 candle per kode.")
    save("CSV",result)
    return result

@app.post("/api/import-week")
def week(symbols:str):
    codes=list(dict.fromkeys(symbols.upper().split(",")))
    if len(codes)>12 or not all(re.fullmatch("[A-Z]{4}",k) for k in codes):
        raise HTTPException(422,"Gunakan hingga 12 kode empat huruf.")
    imported,missing={},[]
    for code in codes:
        try:
            bars=normalize(request_chart(code,"range=5d&interval=1m"),system_time.time(),multi=True)
        except Exception as exc:
            if getattr(exc,"code",None)==429:
                raise HTTPException(429,"Batas permintaan tercapai. Coba lagi nanti.")
            missing.append(code)
            continue
        save("Yahoo",{code:bars})
        imported[code]=len(bars)
    return dict(imported=imported,missing=missing)

app.mount("/",StaticFiles(directory="dist",html=True))



