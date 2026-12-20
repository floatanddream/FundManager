from datetime import date
from unittest import TestCase
from unittest.mock import patch

import pandas as pd

from app import app


class IndexHistoryTest(TestCase):
    def setUp(self):
        self.client = app.test_client()

    @patch("app.ak.index_zh_daily_sina")
    def test_stock_index_history(self, collect):
        collect.return_value = pd.DataFrame([{"date": date(2026, 12, 18), "close": 3990.7}])
        response = self.client.get("/v1/indices/000300")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["name"], "沪深300")
        self.assertEqual(response.json["points"], [{"date": "2026-12-18", "close": 3990.7}])

    def test_reject_unsupported_index(self):
        response = self.client.get("/v1/indices/123456")
        self.assertEqual(response.status_code, 404)

    @patch("app.ak.index_hist_csindex")
    def test_bond_index_increment(self, collect):
        collect.return_value = pd.DataFrame([{"日期": date(2026, 1, 5), "收盘": 250.1}])
        response = self.client.get("/v1/indices/H11009?start=2026-01-05&end=2026-01-06")
        collect.assert_called_once_with(symbol="H11009", start_date="20260105", end_date="20260106")
        self.assertEqual(response.json["points"], [{"date": "2026-01-05", "close": 250.1}])
