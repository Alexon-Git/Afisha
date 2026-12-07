"""Read-only diagnostic: events whose stored start looks shifted or has an invented clock time.

Never writes. SQLite is opened with mode=ro. Usage: python scripts/diagnose_date_shift.py
"""
import os
import sys
from collections import Counter
from datetime import timezone
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.exc import OperationalError  # noqa: E402

from app.config import settings  # noqa: E402

NSK = ZoneInfo('Asia/Novosibirsk')
url = os.environ.get('DATABASE_URL') or settings.database_url
if url.startswith('sqlite:///'):
    path = url[len('sqlite:///'):]
    if not os.path.exists(path):
        sys.exit(f'No SQLite file at {path}: nothing to diagnose. Set DATABASE_URL to a real database.')
    url = f'sqlite:///file:{path}?mode=ro&uri=true'
connect_args = {}
if url.startswith(('postgresql', 'postgres')):
    # Server-side guard: any write in this session fails.
    connect_args['options'] = '-c default_transaction_read_only=on'
engine = create_engine(url, connect_args=connect_args)
flags = Counter()
samples = {}
try:
    conn_ctx = engine.connect()
except OperationalError as exc:
    sys.exit(f'Database unreachable ({type(exc.orig).__name__}). Run inside the compose network or set DATABASE_URL to a reachable read-only replica.')
with conn_ctx as conn:
    if engine.dialect.name == 'sqlite':
        cols = {r[1] for r in conn.execute(text('PRAGMA table_info(events)'))}
    else:  # production may not have migration 0012 yet
        cols = {r[0] for r in conn.execute(text(
            "SELECT column_name FROM information_schema.columns WHERE table_name = 'events'"))}
    has_ts = 'time_specified' in cols
    sql = 'SELECT id, title, datetime, source' + (', time_specified' if has_ts else '') + ' FROM events'
    rows = conn.execute(text(sql)).fetchall()
    for row in rows:
        value = row[2]
        if isinstance(value, str):
            from datetime import datetime
            value = datetime.fromisoformat(value)
        if value is None:
            continue
        utc = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        local = utc.astimezone(NSK)
        specified = bool(row[4]) if has_ts else True
        found = []
        if specified and (local.hour, local.minute) == (0, 0):
            found.append('local_midnight_marked_timed')   # invented 00:00 shown as a real time
        if (utc.hour, utc.minute) == (0, 0) and specified:
            found.append('utc_midnight')                  # date stored as UTC midnight: +7h shift in Novosibirsk
        if not specified and (local.hour, local.minute) != (0, 0):
            found.append('date_only_with_clock')          # date-only flag but clock present
        for f in found:
            flags[f] += 1
            samples.setdefault(f, []).append((row[0], row[1][:50], utc.isoformat(), local.isoformat(), row[3]))
print(f'events scanned: {len(rows)}; time_specified column: {has_ts}')
for name, count in flags.items():
    print(f'\n{name}: {count}')
    for s in samples[name][:10]:
        print('  ', s)
if not flags:
    print('no suspicious dates found')
