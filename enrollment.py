"""Local email enrollment; no export of addresses or codes."""
import hashlib, hmac, os, re, secrets, smtplib, ssl, time
from email.message import EmailMessage
from fastapi import HTTPException
from storage import connection


def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS members(email TEXT PRIMARY KEY, wallet TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS challenges(email TEXT PRIMARY KEY, digest BLOB, sent INTEGER, tries INTEGER);
    CREATE TABLE IF NOT EXISTS deliveries(stamp INTEGER, email TEXT);
    CREATE TABLE IF NOT EXISTS imports(batch TEXT PRIMARY KEY, stamp INTEGER, added INTEGER);
    CREATE TABLE IF NOT EXISTS attempts(stamp INTEGER, client TEXT);
    """)
    db.execute('BEGIN IMMEDIATE')
    columns={c[1] for c in db.execute('PRAGMA table_info(members)')}
    if 'status' not in columns:
        db.execute("ALTER TABLE members ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','disabled'))")
        db.execute("UPDATE members SET status='active' WHERE wallet IS NOT NULL")
    if 'batch' not in columns:
        db.execute('ALTER TABLE members ADD COLUMN batch TEXT')
    db.commit()



def address(raw):
    s = raw.strip().lower()
    local, _, domain = s.partition('@')
    if (not raw.isascii() or len(s)>254 or not re.fullmatch(r"[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*", local)
            or len(local)>64 or '.' not in domain or any(not re.fullmatch(
                r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label) for label in domain.split('.'))):
        raise HTTPException(400,'Periksa alamat email')
    return s


def signature(email, code):
    key = os.getenv('LENS_OTP_KEY','').encode()
    if len(key)<32:
        raise HTTPException(503,'Verifikasi email belum dikonfigurasi')
    return hmac.digest(key, (email+':'+code).encode(), 'sha256')


def deliver(email, code):
    msg = EmailMessage()
    msg['From'] = os.environ['LENS_SMTP_FROM']
    msg['To'] = email
    msg['Subject'] = 'Verifikasi Demo Virtual SahamLens'
    msg.set_content(f'Kode verifikasi: {code}. Berlaku 5 menit. Jangan bagikan kepada siapa pun. Abaikan bila Anda tidak meminta kode ini.')
    host=os.environ['LENS_SMTP_HOST']
    port=int(os.getenv('LENS_SMTP_PORT','465'))
    tls=ssl.create_default_context()
    if port not in (465,587):
        raise ValueError('TLS required')
    with (smtplib.SMTP_SSL(host,465,timeout=12,context=tls) if port==465 else smtplib.SMTP(host,587,timeout=12)) as smtp:
        if port==587:
            smtp.starttls(context=tls)
        smtp.login(os.environ['LENS_SMTP_USER'],os.environ['LENS_SMTP_PASSWORD'])
        smtp.send_message(msg)


def issue(raw,client='local'):
    email = address(raw)
    code = f'{secrets.randbelow(1000000):06d}'
    digest = signature(email,code)
    now = int(time.time())
    with connection() as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('DELETE FROM deliveries WHERE stamp<=?',(now-3600,))
        db.execute('DELETE FROM challenges WHERE sent<=?',(now-300,))
        db.execute('DELETE FROM attempts WHERE stamp<=?',(now-3600,))
        peer=signature('ip',client).hex()
        if db.execute('SELECT count(*) FROM attempts WHERE client=?',(peer,)).fetchone()[0]>=15:
            raise HTTPException(429,'Terlalu banyak permintaan')
        db.execute('INSERT INTO attempts VALUES(?,?)',(now,peer))
        count,last = db.execute('SELECT count(*),max(stamp) FROM deliveries WHERE email=?',(email,)).fetchone()
        if count>=5 or (last is not None and now-last<60) or db.execute('SELECT count(*) FROM deliveries').fetchone()[0]>=100:
            db.commit()  # rejected sends still count toward the peer budget
            raise HTTPException(429,'Batas kirim tercapai. Tunggu sebelum mencoba lagi.')
        db.execute('INSERT INTO deliveries VALUES(?,?)',(now,email))
        if db.execute("SELECT 1 FROM members WHERE email=? AND status!='pending'",(email,)).fetchone():
            return {'ok':True}
        db.execute('INSERT OR REPLACE INTO challenges VALUES(?,?,?,0)',(email,digest,now))
    try:
        deliver(email,code)
    except (KeyError,OSError,ValueError,smtplib.SMTPException):
        with connection() as db:
            db.execute('DELETE FROM deliveries WHERE email=? AND stamp=?',(email,now))
            db.execute('DELETE FROM challenges WHERE email=? AND digest=?',(email,digest))
        raise HTTPException(503,'Pengiriman email gagal. Coba lagi nanti.') from None
    return {'ok':True}


def consume(db,email,code):
    # Caller owns the transaction, including persistence of failed attempts.
    row = db.execute('SELECT digest,sent,tries FROM challenges WHERE email=?',(email,)).fetchone()
    if not row or row[1]+300<=time.time() or row[2]>=5 or not hmac.compare_digest(row[0],signature(email,code)):
        if row:
            db.execute('UPDATE challenges SET tries=tries+1 WHERE email=?',(email,))
        raise HTTPException(400,'OTP salah atau kedaluwarsa. Minta kode baru bila perlu.')
    db.execute('DELETE FROM challenges WHERE email=?',(email,))


def stage(db,rows,apply=False,batch=None):
    # Plain email => pending. Two TSV columns for explicit source status.
    seen={}
    counts=dict(rows=0,invalid=0,duplicate=0,existing=0,new=0,conflict=0,issues=[])
    for n,row in enumerate(rows,1):
        counts['rows']=n
        fields=row.rstrip('\r\n').split('\t')
        state='pending' if len(fields)==1 else fields[-1]
        try:
            email=address(fields[0])
            if len(fields)>2 or state not in ('pending','disabled'):
                raise HTTPException(400)
        except HTTPException:
            kind='invalid'
        else:
            current=db.execute('SELECT status FROM members WHERE email=?',(email,)).fetchone()
            if email in seen:
                kind='duplicate'
            elif current:
                kind='existing' if (current[0]=='disabled')==(state=='disabled') else 'conflict'
            else:
                kind='new'
            seen[email]=state
        counts[kind]+=1
        if kind not in ('existing','new'):
            counts['issues'].append((n,kind))
    if apply and not counts['issues'] and counts['new']:
        batch=batch or secrets.token_hex(16)
        db.execute('INSERT INTO imports VALUES(?,?,?)',(batch,int(time.time()),counts['new']))
        db.executemany('INSERT INTO members(email,status,batch) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING',
                       ((x,s,batch) for x,s in seen.items()))
        counts['batch']=batch
    return counts


if __name__=='__main__':
    import argparse, sys, sqlite3, storage
    parser=argparse.ArgumentParser(description='stdin: email or email TAB pending|disabled')
    parser.add_argument('--apply',action='store_true')
    args=parser.parse_args()
    if args.apply:
        with connection() as db:
            init(db)
            db.execute('BEGIN IMMEDIATE')
            result=stage(db,sys.stdin,True)
    else:
        with sqlite3.connect(':memory:') as db:
            if storage.DB.exists():
                with sqlite3.connect(storage.DB.as_uri()+'?mode=ro',uri=True) as src:
                    db.execute('CREATE TABLE members(email TEXT PRIMARY KEY,wallet TEXT UNIQUE,status TEXT,batch TEXT)')
                    cols={c[1] for c in src.execute('PRAGMA table_info(members)')}
                    if cols:
                        field='status' if 'status' in cols else "CASE WHEN wallet IS NULL THEN 'pending' ELSE 'active' END"
                        db.executemany('INSERT INTO members(email,status) VALUES(?,?)',src.execute('SELECT email,'+field+' FROM members'))
            init(db)
            result=stage(db,sys.stdin)
    print(result)
    if result['issues'] or not result['rows']:
        sys.exit(2)
