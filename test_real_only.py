import unittest
from pathlib import Path


class RealOnly(unittest.TestCase):
    def test_no_demo_entry_or_synthetic_quotes(self):
        ui = Path(__file__).with_name('app.tsx').read_text(encoding="utf-8")
        for marker in ('function demo(', '?demo=', 'setMarket(sample)', 'Math.sin(', '15420 - i', '12500 + i', 'Kembali ke simulasi'):
            with self.subTest(marker=marker):
                self.assertFalse(marker in ui)
