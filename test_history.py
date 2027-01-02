import tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import history as h
from actions import entry_actions
import storage

D = 1798588800  # Wednesday, 30 Dec 2026, WIB wall clock
NOW = D + 9*3600 + 25*60


def chart(price=100):
    quote = dict(open=[100],close=[price],high=[110],low=[90],volume=[1000])
    return dict(timestamp=[D+7200], indicators=dict(quote=[quote]))


class HistoryTests(unittest.TestCase):
    def test_lab_requires_local_master(self):
        with self.assertRaises(h.HTTPException) as error:
            h.lab_snapshot()
        self.assertEqual(error.exception.status_code, 422)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for ctx in (patch.object(storage,'DB',Path(tmp.name)/'daily.db'),patch.object(h,'state',{})):
            ctx.start()
            self.addCleanup(ctx.stop)

    @patch('history.request_chart')
    def test_cutoff(self, request):
        request.return_value = chart()
        with self.assertRaises(ValueError):
            h.fetch('AAAA',None,NOW-1)
        self.assertEqual(h.fetch('AAAA',None,NOW)[0][1],D)

    @patch('history.request_chart')
    def test_overlap_and_correction(self,request):
        request.side_effect = [chart(),chart(105)]
        h.sync(['AAAA'],NOW)
        h.sync(['AAAA'],NOW+h.DAY)
        self.assertIn(f'period1={D-7*h.DAY-h.WIB}&',request.call_args.args[1])
        self.assertEqual(h.status()['bars'],1)
        self.assertEqual(h.candles('AAAA')[0]['close'],105)

    @patch('history.request_chart')
    def test_saves_yahoo_entry_action_and_keeps_its_first_observation(self, request):
        request.return_value = dict(chart(), events={"dividends": {"one": {"date": D+7200}}})
        h.sync(['AAAA'], NOW)
        h.sync(['AAAA'], NOW+h.DAY)
        with storage.connection() as db:
            self.assertEqual(entry_actions(db, {"AAAA"}),
                             {"AAAA": [dict(date=D, kind="dividends", knownAt=NOW)]})
            self.assertEqual(entry_actions(db, {"AAAA"}, retrospective=True),
                             {"AAAA": [dict(date=D, kind="dividends")]})

    @patch('history.request_chart')
    def test_split_reload(self,request):
        request.side_effect = [chart(),dict(chart(),events={'splits':{'1':{}}}),chart(99)]
        h.sync(['AAAA'],NOW)
        h.sync(['AAAA'],NOW)
        self.assertEqual(request.call_count,3)
        self.assertIn(f'period1={D-h.WIB}&',request.call_args.args[1])
        self.assertEqual(h.candles('AAAA')[0]['close'],99)

    @patch('history.request_chart')
    def test_invalid_and_rate_limit_keep_previous(self,request):
        request.side_effect = [chart(),chart(999),h.HTTPError('',429,'',{},None)]
        for _ in range(3):
            h.sync(['AAAA'],NOW)
        self.assertEqual(h.status()['errors']['AAAA'],'HTTP 429')
        self.assertEqual(h.candles('AAAA')[0]['close'],100)
