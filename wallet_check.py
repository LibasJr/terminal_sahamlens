"""Offline reconciliation / backup rehearsal. No repair or deletion."""
from contextlib import closing
from pathlib import Path
import re, sqlite3
import storage


def opened(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError('Missing or unsafe file')
    return closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True))


def inspect(root):
    folder=root/'wallets'
    if folder.is_symlink(): raise ValueError('Unsafe wallet folder')
    with opened(root/'market.sqlite3') as registry:
        if registry.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:
            raise ValueError('Registry integrity')
        rows=registry.execute('SELECT email,wallet,status FROM members').fetchall()
    paths=set(folder.glob('*.sqlite3'))
    expected=set()
    invalid=0
    for email,key,state in rows:
        if key is None and state in ('disabled','pending'): continue
        if not re.fullmatch('[0-9a-f]{32}',key or '') or state not in ('active','disabled'):
            invalid+=1
            continue
        path=folder/(key+'.sqlite3')
        expected.add(path)
        if path not in paths: continue
        try:
            with opened(path) as db:
                if (db.execute('PRAGMA integrity_check').fetchall()!=[('ok',)] or
                    db.execute('SELECT name FROM virtual_user').fetchall()!=[(email,)]):
                    invalid+=1
        except (ValueError,sqlite3.Error):
            invalid+=1
    return dict(members=len(rows),wallets=len(paths),orphan=len(paths-expected),missing=len(expected-paths),invalid=invalid)


def clean(report):
    return not any(report[k] for k in ('invalid','missing','orphan'))


def snapshot(root,target):
    # Requires a quiescent sandbox: SQLite backup is consistent per file only.
    if not clean(inspect(root)): raise ValueError('Reconciliation required')
    target.mkdir(mode=0o700,exist_ok=False)
    (target/'wallets').mkdir(mode=0o700)
    for path in (root/'market.sqlite3',*(root/'wallets').glob('*.sqlite3')):
        dest=target/path.relative_to(root)
        dest.touch(mode=0o600,exist_ok=False)
        with opened(path) as src,closing(sqlite3.connect(dest)) as out:
            src.backup(out)
    report=inspect(target)
    if not clean(report) or report!=inspect(root): raise ValueError('Backup mismatch')
    return report


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description='Run only with writers stopped')
    parser.add_argument('--snapshot',type=Path)
    args=parser.parse_args()
    root=storage.DB.parent
    report=snapshot(root,args.snapshot) if args.snapshot else inspect(root)
    print(report)
    if not clean(report): raise SystemExit(2)
