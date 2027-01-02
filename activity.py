"""Presence recorded in the same database as the authenticated session."""
WINDOW = 300

def record(db, now, login=False):
    db.execute("""CREATE TABLE IF NOT EXISTS operator_activity (
        id INTEGER PRIMARY KEY CHECK(id=1), last_login INTEGER, last_seen INTEGER NOT NULL)""")
    db.execute("""INSERT INTO operator_activity VALUES(1,?,?)
        ON CONFLICT(id) DO UPDATE SET
          last_login=coalesce(excluded.last_login,operator_activity.last_login),
          last_seen=max(excluded.last_seen,operator_activity.last_seen)
        WHERE excluded.last_login IS NOT NULL OR excluded.last_seen>=operator_activity.last_seen+60""",
        (now if login else None, now))


def snapshot(db, now):
    account = db.execute("SELECT name, token IS NOT NULL AND expires>? FROM virtual_user", (now,)).fetchone()
    if account is None:
        return None
    tracked = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='operator_activity'").fetchone()
    times = db.execute("SELECT last_login,last_seen FROM operator_activity").fetchone() if tracked else None
    login, seen = times or (None, None)
    return dict(name=account[0], last_login=login, last_seen=seen,
                online=bool(account[1] and seen is not None and now-WINDOW <= seen <= now))
