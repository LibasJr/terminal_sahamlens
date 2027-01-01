import unittest
from research import actions


class ActionTest(unittest.TestCase):
    def test_events_wib(self):
        rows = actions({"events": {"dividends": {"a": {"date": 64800}},
                                   "splits": {"b": {"date": 0}, "bad": {}}}})
        self.assertEqual(rows, [{"date": "1970-01-02", "kind": "Ex-dividen"},
                                {"date": "1970-01-01", "kind": "Stock split"}])
        self.assertEqual(actions({}), [])
