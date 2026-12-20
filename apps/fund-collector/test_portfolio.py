from datetime import date
from unittest import TestCase
from unittest.mock import patch

import pandas as pd

from portfolio import allocations, collect_portfolio, stock_reports


class PortfolioTests(TestCase):
    @patch("portfolio.ak.fund_portfolio_hold_em")
    def test_preserves_quarter_reports_for_cross_period_comparison(self, holdings):
        holdings.return_value = pd.DataFrame([
            ("2026年2季度股票投资明细", "600001", "甲", 5),
            ("2026年2季度股票投资明细", "00700", "乙", 4),
            ("2026年3季度股票投资明细", "600001", "甲", 6),
        ], columns=["季度", "股票代码", "股票名称", "占净值比例"])
        assets = [{"reportDate": "2026-06-30", "stock": 9}, {"reportDate": "2026-09-30", "stock": 10}]
        reports, retry = stock_reports("001577", assets, date(2026, 12, 12))
        latest, full = reports[0], reports[1]
        self.assertFalse(retry)
        self.assertFalse(latest["full"])
        self.assertEqual(latest["stocks"][0]["code"], "600001")
        self.assertTrue(full["full"])
        self.assertEqual([row["code"] for row in full["stocks"]], ["600001", "00700"])

    @patch("portfolio.stock_reports", side_effect=TimeoutError())
    @patch("portfolio.allocations", return_value=[{"stock": 85.27}])
    def test_keeps_allocation_on_holdings_timeout(self, assets, holdings):
        with self.assertLogs(level="ERROR"):
            data = collect_portfolio("001577")
        self.assertTrue(data["retryHoldings"])
        self.assertEqual(data["allocations"], assets.return_value)

    @patch("portfolio.requests.get")
    def test_reads_history_by_header_and_keeps_unknown_values(self, get):
        get.return_value.content = """
        <table><tr><th>报告期</th><th>股票占净比</th><th>债券占净比</th><th>现金占净比</th><th>存托凭证占净比</th></tr>
        <tr><td>2026-09-30</td><td>---</td><td>20%</td><td>30%</td><td>5%</td></tr></table>
        <script>var chartData = {"Dates":["2026-06-30","2026-09-30"],"GP":[60,0],"ZQ":[10,20],"XJ":[20,30]};</script>
        """.encode()
        rows = allocations("001577")
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["stock"], 0)
        self.assertIsNone(rows[1].get("depositaryReceipts"))
        self.assertEqual(rows[0]["depositaryReceipts"], 5)
        self.assertEqual(rows[1]["stock"], 60)

    @patch("portfolio.ak.fund_portfolio_hold_em")
    def test_reads_all_asset_report_years_and_marks_overseas_unclassified(self, holdings):
        holdings.side_effect = [
            pd.DataFrame([("2024年2季度股票投资明细", "00700", "腾讯", 5)],
                columns=["季度", "股票代码", "股票名称", "占净值比例"]),
            pd.DataFrame([("2026年2季度股票投资明细", "600001", "甲", 5)],
                columns=["季度", "股票代码", "股票名称", "占净值比例"]),
        ]
        reports, retry = stock_reports("001557", [
            {"reportDate": "2024-06-30", "stock": 5},
            {"reportDate": "2026-06-30", "stock": 5},
        ], date(2026, 12, 12), overseas=True)
        self.assertFalse(retry)
        self.assertEqual([row["reportDate"] for row in reports], ["2026-06-30", "2024-06-30"])
        self.assertEqual(reports[0]["stocks"][0]["market"], "unknown")
        self.assertFalse(any(row["full"] for row in reports))
