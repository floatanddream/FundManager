from datetime import date
from unittest import TestCase
from unittest.mock import patch

import pandas as pd

from portfolio import collect_portfolio, industry_history, stock_reports


class PortfolioTests(TestCase):
    @patch("portfolio.ak.stock_industry_clf_hist_sw")
    @patch("portfolio.ak.fund_portfolio_hold_em")
    def test_matches_industry_at_disclosure_date(self, holdings, history):
        industry_history.cache_clear()
        self.addCleanup(industry_history.cache_clear)
        history.return_value = pd.DataFrame([
            ("600001", date(2024, 1, 1), "270101"),
            ("600001", date(2026, 7, 1), "270501"),
        ], columns=["symbol", "start_date", "industry_code"])
        holdings.return_value = pd.DataFrame([
            ("2026年2季度股票投资明细", "600001", "甲", 5),
            ("2026年2季度股票投资明细", "00700", "乙", 4),
            ("2026年3季度股票投资明细", "600001", "甲", 6),
        ], columns=["季度", "股票代码", "股票名称", "占净值比例"])
        assets = [{"reportDate": "2026-06-30", "stock": 9}, {"reportDate": "2026-09-30", "stock": 10}]
        latest, full = stock_reports("001577", assets, date(2026, 12, 12))
        self.assertFalse(latest["full"])
        self.assertEqual(latest["stocks"][0]["industry"], "消费电子")
        self.assertTrue(full["full"])
        self.assertEqual([row["industry"] for row in full["stocks"]], ["半导体", None])

    @patch("portfolio.stock_reports", side_effect=TimeoutError())
    @patch("portfolio.allocations", return_value=[{"stock": 85.27}])
    def test_keeps_allocation_on_holdings_timeout(self, assets, holdings):
        with self.assertLogs(level="ERROR"):
            data = collect_portfolio("001577")
        self.assertTrue(data["retryHoldings"])
        self.assertEqual(data["allocations"], assets.return_value)
