from datetime import date
from unittest import TestCase
from unittest.mock import patch

import pandas as pd

from portfolio_industries import classify_reports, industry_history


class PortfolioIndustryTests(TestCase):
    def test_classifies_domestic_at_report_date_and_leaves_foreign_unknown(self):
        industry_history.cache_clear()
        self.addCleanup(industry_history.cache_clear)
        frame = pd.DataFrame([
            ("600001", date(2024, 1, 1), "270101"),
            ("600001", date(2026, 7, 1), "270501"),
        ], columns=["symbol", "start_date", "industry_code"])
        reports = [{"reportDate": "2026-06-30", "stocks": [
            {"code": "600001", "name": "甲", "weight": 5},
            {"code": "00700", "name": "乙", "weight": 4},
        ]}]
        with patch("portfolio_industries.ak.stock_industry_clf_hist_sw", return_value=frame):
            self.assertFalse(classify_reports(reports, date(2026, 12, 12)))
        self.assertEqual(reports[0]["stocks"][0]["industry"], "半导体")
        self.assertEqual(reports[0]["stocks"][0]["market"], "CN")
        self.assertIsNone(reports[0]["stocks"][1]["industry"])
        self.assertEqual(reports[0]["stocks"][1]["market"], "unknown")

    def test_keeps_holdings_and_requests_retry_on_classification_failure(self):
        industry_history.cache_clear()
        self.addCleanup(industry_history.cache_clear)
        reports = [{"reportDate": "2026-09-30", "stocks": [
            {"code": "600001", "name": "甲", "weight": 5},
        ]}]
        with patch("portfolio_industries.ak.stock_industry_clf_hist_sw", side_effect=TimeoutError()):
            self.assertTrue(classify_reports(reports, date(2026, 12, 12)))
        self.assertEqual(len(reports[0]["stocks"]), 1)
        self.assertIsNone(reports[0]["stocks"][0]["industry"])

    def test_overseas_fund_does_not_get_domestic_industry_classification(self):
        reports = [{"reportDate": "2026-09-30", "stocks": [
            {"code": "600001", "name": "甲", "weight": 5},
        ]}]
        with patch("portfolio_industries.ak.stock_industry_clf_hist_sw") as source:
            self.assertFalse(classify_reports(reports, date(2026, 12, 12), overseas=True))
        source.assert_not_called()
        self.assertEqual(reports[0]["stocks"][0]["market"], "unknown")
        self.assertIsNone(reports[0]["stocks"][0]["industry"])
