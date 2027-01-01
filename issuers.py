"""Local issuer snapshots; no connection to the legacy terminal."""
import csv, hashlib, io, json, os, re, threading, time
from pathlib import Path
from urllib.parse import urlsplit
import urllib3
from fastapi import APIRouter, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from storage import connection

router = APIRouter()
LIMIT = 2_000_000
BOARDS = {"Utama", "Pengembangan", "Pemantauan Khusus", "Akselerasi", "Ekonomi Baru"}
lock = threading.RLock()
warning = ""
checked = 0


def parse(raw):
    if len(raw) > LIMIT:
        raise ValueError("Maksimum 2 MB")
    try:
        reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
        keys = reader.fieldnames or []
        if not {"code", "name", "listing_board"}.issubset(keys) or len(set(keys)) != len(keys):
            raise ValueError("Kolom wajib code,name,listing_board")
        items = {}
        for row in reader:
            code, name, board = ((row[k] or "").strip() for k in ("code", "name", "listing_board"))
            if (None in row or None in row.values() or not re.fullmatch("[A-Z]{4}", code) or code in items or
                    not name or len(name)>250 or board not in BOARDS):
                raise ValueError(f"Baris {reader.line_num}: kode ganda atau data tidak valid")
            items[code] = dict(name=name, board=board)
    except (UnicodeError, csv.Error) as exc:
        raise ValueError("CSV UTF-8 tidak valid") from exc
    if not items:
        raise ValueError("Daftar kosong")
    return items


def latest(db):
    db.execute("""CREATE TABLE IF NOT EXISTS issuer_snapshots(
      id INTEGER PRIMARY KEY, stamp INTEGER, source TEXT, digest TEXT, payload TEXT)""")
    row = db.execute("SELECT stamp,source,digest,payload FROM issuer_snapshots ORDER BY id DESC LIMIT 1").fetchone()
    return (row[0],row[1],row[2],json.loads(row[3])) if row else (0,"","",{})


def store(raw, source, manual=False):
    global warning
    items = parse(raw)
    payload = json.dumps(items, sort_keys=True, ensure_ascii=False)
    digest = hashlib.sha256(payload.encode()).hexdigest()
    with lock, connection() as db:
        db.execute("BEGIN IMMEDIATE")
        _,_,old,previous = latest(db)
        if old != digest:
            missing = set(previous) - set(items)
            if missing:
                raise ValueError(f"{len(missing)} kode lama hilang. Periksa daftar lengkap; master lama dipertahankan.")
            if not manual and len(items)<500:
                raise ValueError("Sumber otomatis kurang dari 500 emiten")
            if not manual and db.execute("SELECT 1 FROM issuer_snapshots WHERE digest=?",(digest,)).fetchone():
                raise ValueError("Sumber mengulang versi lama; pembaruan ditahan")
            db.execute("INSERT INTO issuer_snapshots(stamp,source,digest,payload) VALUES(?,?,?,?)",
                       (int(time.time()),source,digest,payload))
        warning = ""
        return len(items)


def refresh():
    global checked, warning
    url = os.getenv("IDX_CSV_URL")
    path = Path(os.getenv("IDX_LIST", str(Path(__file__).parent / ".local" / "all.csv")))
    try:
        if url:
            parsed = urlsplit(url)
            if parsed.scheme != "https" or not parsed.hostname or parsed.username is not None:
                raise ValueError("URL sumber harus HTTPS tanpa kredensial")
            with urllib3.PoolManager().request("GET",url,timeout=10,retries=False,
                     redirect=False,preload_content=False,headers={"Accept-Encoding":"identity"}) as res:
                if res.status != 200 or res.headers.get("Content-Encoding","identity") != "identity":
                    raise ValueError(f"CSV HTTPS tidak tersedia (HTTP {res.status})")
                data = res.read(LIMIT+1)
            store(data,"HTTPS")
        elif path.is_file():
            with path.open("rb") as f:
                store(f.read(LIMIT+1),"CSV lokal")
        else:
            warning = "CSV sumber tidak ditemukan" if os.getenv("IDX_LIST") else ""
    except (OSError,urllib3.exceptions.HTTPError):
        warning = "Sumber tidak terjangkau; master lokal dipertahankan"
    except ValueError:
        warning = "Sumber tidak valid atau daftar tidak lengkap; master lama dipertahankan"
    checked = int(time.time())


@router.get("/api/universe")
def universe():
    with connection() as db:
        items = latest(db)[3]
    if not items:
        raise HTTPException(422,"Impor CSV master emiten di Scanner.")
    return items


@router.get("/api/issuers")
def status():
    with connection() as db:
        stamp,source,_,items = latest(db)
    return dict(count=len(items), stamp=stamp, source=source, warning=warning, checked=checked,
                mode="HTTPS · 6 jam" if os.getenv("IDX_CSV_URL") else "CSV lokal · 1 menit")


@router.post("/api/issuers")
async def upload(request:Request):
    if request.headers.get("x-sahamlens") != "import" or request.headers.get("sec-fetch-site","same-origin") != "same-origin":
        raise HTTPException(403,"Impor hanya melalui terminal lokal")
    raw = bytearray()
    async for chunk in request.stream():
        raw.extend(chunk)
        if len(raw)>LIMIT:
            raise HTTPException(413,"Maksimum 2 MB")
    try:
        await run_in_threadpool(store,raw,"Impor manual",True)
    except ValueError as exc:
        raise HTTPException(422,str(exc)) from exc
    return await run_in_threadpool(status)
