from unittest import TestCase
from datetime import date
from unittest.mock import patch

import pandas as pd
from akshare.utils.http import Push2RateLimitError

from app import app


class FundHistoryTest(TestCase):
    def setUp(self):
        self.client = app.test_client()

    @patch("fund_history.requests.get")
    def test_public_events(self, collect):
        tables = [
            pd.DataFrame([{"权益登记日": "2026-01-16", "除息日": "2026-01-19",
                           "分红发放日": "2026-01-27", "每10份分红": "每10份派现金1.2300元"}]),
            pd.DataFrame([{"拆分折算日": "2012-05-11", "拆分类型": "份额折算", "拆分折算比例": "1:0.3709"}]),
        ]
        collect.return_value.text = "".join(table.to_html(index=False) for table in tables)
        data = self.client.get("/v1/funds/510300/events").get_json()
        self.assertEqual(data["dividends"][0]["cashPerShare"], 0.123)
        self.assertEqual(data["splits"][0]["ratio"], "1:0.3709")

    @patch("fund_history.ak.fund_etf_hist_em")
    def test_unadjusted_daily_bar_and_rate_limit(self, collect):
        collect.side_effect = [
            pd.DataFrame([{"日期": "2026-12-01", "开盘": 2.957, "最高": 2.965, "最低": 2.944,
                           "收盘": 2.965, "成交量": 7048783, "成交额": 2083649509}]),
            Push2RateLimitError("行情受限"),
        ]
        path = "/v1/funds/510050/klines?start=2026-12-01&end=2026-12-01"
        data = self.client.get(path).get_json()
        self.assertEqual(data["bars"][0]["volumeLots"], 7048783)
        self.assertEqual(collect.call_args.kwargs["adjust"], "")
        self.assertEqual(self.client.get(path).status_code, 429)

    @patch("fund_history.ak.fund_etf_hist_sina")
    def test_sina_daily_bar(self, collect):
        collect.return_value = pd.DataFrame([
            {"date": date(2026, 12, 18), "open": 4.078, "high": 4.098, "low": 4.051,
             "close": 4.078, "volume": 3616433825, "amount": 14715367199},
        ])
        path = "/v1/funds/510300/klines?start=2026-12-18&end=2026-12-18&source=sina&market=SH"
        data = self.client.get(path).get_json()
        collect.assert_called_once_with(symbol="sh510300")
        self.assertEqual(data["source"], "sina")
        self.assertEqual(data["bars"][0]["volumeLots"], 36164338.25)
