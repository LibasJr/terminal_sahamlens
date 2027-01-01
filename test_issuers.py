import os, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import issuers as m
import storage

HEADER = b'code,name,listing_board\n'
CSV = HEADER + b'AAAA,Alpha,Utama\nBBBB,Beta,Akselerasi\n'


class MasterTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / 'list.csv'
        for ctx in (patch.object(storage,'DB',self.path.with_suffix('.db')),
                    patch.dict(os.environ,IDX_LIST=str(self.path),IDX_CSV_URL=''),
                    patch.object(m,'warning',''),patch.object(m,'checked',0)):
            ctx.start()
            self.addCleanup(ctx.stop)

    def test_invalid(self):
        for raw in (HEADER, CSV+b'AAAA,Other,Utama\n', CSV+b'CCCC,C,Unknown\n', CSV+b'BAD,X,Utama',b'x'*(m.LIMIT+1)):
            with self.assertRaises(ValueError):
                m.parse(raw)

    def test_persist_and_protect(self):
        m.store(CSV,'manual',True)
        m.store(CSV,'manual',True)
        with storage.connection() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM issuer_snapshots').fetchone()[0],1)
        with self.assertRaises(ValueError):
            m.store(HEADER+b'AAAA,Alpha,Utama\n','manual',True)
        m.refresh()
        self.assertTrue(m.warning)
        self.assertEqual(len(m.universe()),2)

    def test_refresh(self):
        import itertools, string
        codes=itertools.islice(itertools.product(string.ascii_uppercase,repeat=4),500)
        raw=HEADER+''.join(''.join(c)+',Test,Utama\n' for c in codes).encode()
        self.path.write_bytes(raw)
        m.refresh()
        self.assertEqual(m.status()['count'],500)
        self.path.write_bytes(raw+b'ZZZZ,New,Ekonomi Baru\n')
        m.refresh()
        self.assertEqual(m.universe()['ZZZZ']['board'],'Ekonomi Baru')
        self.path.write_bytes(raw)
        m.refresh()
        self.assertTrue(m.warning)
        self.assertEqual(m.status()['count'],501)

    def test_https_failure(self):
        m.store(CSV,'manual',True)
        with patch.dict(os.environ,IDX_CSV_URL='https://example.invalid/a.csv'), patch('issuers.urllib3.PoolManager') as pool:
            pool.return_value.request.return_value.__enter__.return_value.status=403
            m.refresh()
            self.assertTrue(m.warning)
            self.assertEqual(len(m.universe()),2)
