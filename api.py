import csv, io, math, re
from datetime import datetime, timezone
from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles

from feed import router

app = FastAPI()
app.include_router(router)

@app.post("/api/bars")
async def bars(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data)>2000000:
            raise HTTPException(413,"Maksimum 2 MB")
    result = {}
    day = None
    try:
        for row in csv.DictReader(io.StringIO(data.decode("utf-8-sig"))):
            code = row["code"].strip().upper()
            if not re.fullmatch("[A-Z]{4}",code):
                raise ValueError
            time = int(datetime.strptime(row["time"],"%Y-%m-%d %H:%M").replace(tzinfo=timezone.utc).timestamp())
            if day is None:
                day = time // 86400
            if time // 86400 != day:
                raise ValueError
            o,h,l,c,v = (float(row[k]) for k in ("open","high","low","close","volume"))
            series = result.setdefault(code,[])
            if not all(map(math.isfinite,(o,h,l,c,v))) or not 0<l<=min(o,c)<=max(o,c)<=h or v<0 or (series and time<=series[-1]["time"]):
                raise ValueError
            series.append(dict(time=time,open=o,high=h,low=l,close=c,volume=v))
        if not result or any(len(s)<21 for s in result.values()):
            raise ValueError
    except (ValueError,TypeError,KeyError,AttributeError,csv.Error,OverflowError):
        raise HTTPException(422,"Periksa format CSV, urutan waktu dan minimal 21 candle per kode.")
    return result

app.mount("/",StaticFiles(directory="dist",html=True))


