import unittest
from research import actions
from unittest.mock import patch
from actions import inspect_chart

class AuditTests(unittest.TestCase):
    @patch('actions.normalize', return_value=[dict(time=0, close=100)])
    def test_mismatch_and_invalid_ratio(self, normalized):
        self.assertTrue(inspect_chart({}, {0: 99}, 86400)[0])
        with self.assertRaises(ValueError):
            inspect_chart({'events':{'splits':{'a':dict(date=0,numerator=-1,denominator=1)}}},{0:100},86400)



class ActionTest(unittest.TestCase):
    def test_events_wib(self):
        rows = actions({"events": {"dividends": {"a": {"date": 64800}},
                                   "splits": {"b": {"date": 0}, "bad": {}}}})
        self.assertEqual(rows, [{"date": "1970-01-02", "kind": "Ex-dividen"},
                                {"date": "1970-01-01", "kind": "Stock split"}])
        self.assertEqual(actions({}), [])
