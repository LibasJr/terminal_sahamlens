"""Append-only annual statements with dates backed by the supplied source."""
import argparse
import csv
from datetime import date, datetime, timedelta, timezone
import io
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

import issuers
from storage import connection

COLUMNS = ("code", "period_end", "published", "currency", "net_income", "equity", "source_url", "publication_url")
LIMIT = 1_000_000
SEED = Path(__file__).parent / "data" / "fundamental-publications.json"


def init(db):
    db.execute("""CREATE TABLE IF NOT EXISTS fundamental_versions (
        code TEXT NOT NULL, period_end TEXT NOT NULL, published TEXT NOT NULL,
        currency TEXT NOT NULL, net_income INTEGER NOT NULL, equity INTEGER NOT NULL,
        source_url TEXT NOT NULL, publication_url TEXT NOT NULL,
        PRIMARY KEY(code,period_end,published)
    ) WITHOUT ROWID""")


def iso(value):
    parsed = date.fromisoformat(value)
    if parsed.isoformat() != value:
        raise ValueError()
    return parsed


def valid_url(value):
    url = urlsplit(value)
    return url.scheme == "https" and url.hostname and url.username is None and len(value) <= 1000


def validate(rows):
    today = datetime.now(timezone(timedelta(hours=7))).date()
    result = []
    for no, row in enumerate(rows, start=1):
        try:
            code, period, published, currency, income, equity, source, proof = row
            if (not re.fullmatch("[A-Z]{4}", code) or code == "IHSG" or
                not re.fullmatch("[A-Z]{3}", currency) or not iso(period) < iso(published) <= today or
                not all(re.fullmatch(r"-?\d{1,18}",str(n)) for n in (income,equity)) or
                not (valid_url(source) and valid_url(proof))):
                raise ValueError()
            result.append((code,period,published,currency,int(income),int(equity),source,proof))
        except (ValueError, TypeError):
            raise ValueError(f"Baris data {no} tidak valid. Periksa tanggal, nilai dalam unit penuh, dan sumber HTTPS.") from None
    if not result:
        raise ValueError("Tidak ada baris laporan untuk diimpor.")
    return result


def parse_csv(raw):
    if len(raw)>LIMIT:
        raise ValueError("Berkas maksimal 1 MB.")
    try:
        reader=csv.reader(io.StringIO(raw.decode("utf-8-sig")), strict=True)
        if tuple(next(reader, [])) != COLUMNS:
            raise ValueError("Header CSV tidak sesuai template.")
        return validate([row for row in reader if row])
    except (UnicodeError, csv.Error):
        raise ValueError("Berkas harus berupa CSV UTF-8 yang valid.") from None


def store(rows):
    added = duplicates = 0
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        init(db)
        master = issuers.latest(db)[3]
        for row in rows:
            code, period, published = row[:3]
            if code not in master:
                raise ValueError(f"{code} tidak ditemukan di master emiten.")
            old = db.execute("""SELECT * FROM fundamental_versions
                WHERE code=? AND period_end=? AND published=?""", (code,period,published)).fetchone()
            if old:
                if old != row:
                    raise ValueError(f"Versi {code} {period} terbit {published} sudah tercatat dengan isi berbeda.")
                duplicates += 1
                continue
            db.execute("INSERT INTO fundamental_versions VALUES(?,?,?,?,?,?,?,?)", row)
            added += 1
    return dict(added=added, duplicates=duplicates)


def versions():
    with connection() as db:
        init(db)
        rows = db.execute("SELECT * FROM fundamental_versions ORDER BY code,period_end DESC,published DESC").fetchall()
    return [dict(zip(COLUMNS,row)) for row in rows]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Impor laporan tahunan dengan tanggal publikasi.")
    parser.add_argument("file", nargs="?", type=Path, help="CSV dengan header arsip fundamental")
    parser.add_argument("--seed", action="store_true", help="Impor dataset awal dari publikasi emiten")
    args = parser.parse_args()
    if bool(args.file) == args.seed:
        parser.error("Pilih satu berkas CSV atau --seed.")
    try:
        if args.seed:
            rows = validate(json.loads(SEED.read_text("utf-8")))
        else:
            with args.file.open("rb") as stream:
                rows = parse_csv(stream.read(LIMIT+1))
        print(json.dumps(store(rows)))
    except (ValueError, OSError) as error:
        parser.exit(1, str(error)+"\n")
