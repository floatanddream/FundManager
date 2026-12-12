import unittest
from unittest.mock import patch

from app import app


class FakeNavFrame:
    empty = False

    def __getitem__(self, _columns):
        return self

    def dropna(self):
        return self

    def itertuples(self, index=False, name=None):
        return iter([
            ("2026-12-11", 1.25),
            ("2026-12-09", 1.2),
            ("2026-12-10", 0),
            ("invalid", 1.3),
        ])


class FakePerformanceFrame:
    def __init__(self, rows):
        self.rows = rows
        self.empty = not rows

    def __getitem__(self, _columns):
        return self

    def itertuples(self, index=False, name=None):
        return iter(self.rows)


class TradingDaysRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_returns_official_trading_days_for_requested_range(self):
        response = self.client.get("/v1/market/trading-days?start=2026-02-13&end=2026-02-25")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {
            "dates": ["2026-02-13", "2026-02-24", "2026-02-25"]
        })

    def test_returns_503_when_range_exceeds_published_calendar_coverage(self):
        response = self.client.get("/v1/market/trading-days?start=2026-12-31&end=2027-01-02")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.get_json(), {"message": "交易日历暂未覆盖请求日期"})

    def test_rejects_invalid_or_reversed_range(self):
        invalid = self.client.get("/v1/market/trading-days?start=2026-2-01")
        reversed_range = self.client.get("/v1/market/trading-days?start=2026-02-02&end=2026-02-01")

        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(reversed_range.status_code, 400)

    def test_uses_end_year_when_start_is_omitted(self):
        response = self.client.get("/v1/market/trading-days?end=2025-01-07")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"dates": ["2025-01-02", "2025-01-03", "2025-01-06", "2025-01-07"]})


class IntradayEstimateRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    @patch("app.requests.get")
    def test_returns_source_estimate_and_converts_timestamp_to_utc(self, get):
        get.return_value.json.return_value = {
            "data": [{
                "FCODE": "161725",
                "GSZZL": "-1.19",
                "GZTIME": "2026-12-11 15:00",
                "GSZ": "0.6274",
            }]
        }

        response = self.client.get("/v1/funds/161725/intraday-estimate")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {
            "estimate": {
                "fundCode": "161725",
                "tradeDate": "2026-12-11",
                "estimatedAt": "2026-12-11T07:00:00.000Z",
                "nav": 0.6274,
                "changePercent": -1.19,
            }
        })

    @patch("app.requests.get")
    def test_returns_null_when_source_has_no_estimate(self, get):
        get.return_value.json.return_value = {
            "data": [{
                "FCODE": "001577",
                "GSZZL": None,
                "GZTIME": None,
                "GSZ": None,
            }]
        }

        response = self.client.get("/v1/funds/001577/intraday-estimate")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"estimate": None})


class NavHistoryRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    @patch("app.ak.fund_open_fund_info_em", return_value=FakeNavFrame())
    def test_returns_sorted_valid_navs_in_requested_date_range(self, collect):
        response = self.client.get(
            "/v1/funds/001577/nav-history?startDate=2026-12-10&endDate=2026-12-11"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {
            "navs": [
                {"fundCode": "001577", "navDate": "2026-12-11", "nav": 1.25},
            ]
        })
        collect.assert_called_once_with(symbol="001577", indicator="单位净值走势")

    def test_rejects_invalid_code_dates_and_reversed_range(self):
        invalid_code = self.client.get("/v1/funds/abc/nav-history?startDate=2026-12-01&endDate=2026-12-11")
        invalid_date = self.client.get("/v1/funds/001577/nav-history?startDate=2026-2-01&endDate=2026-12-11")
        reversed_range = self.client.get("/v1/funds/001577/nav-history?startDate=2026-12-11&endDate=2026-12-01")

        self.assertEqual(invalid_code.status_code, 400)
        self.assertEqual(invalid_date.status_code, 400)
        self.assertEqual(reversed_range.status_code, 400)

    @patch("app.ak.fund_open_fund_info_em", side_effect=RuntimeError("upstream unavailable"))
    def test_returns_gateway_error_when_source_fails(self, _collect):
        response = self.client.get(
            "/v1/funds/001577/nav-history?startDate=2026-12-01&endDate=2026-12-11"
        )

        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.get_json(), {"message": "历史净值暂时无法获取"})


class FundPerformanceRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    @patch("app.ak.fund_open_fund_info_em")
    def test_returns_ascending_nav_history_with_optional_cumulative_nav(self, collect):
        collect.side_effect = [
            FakePerformanceFrame([
                ("2026-12-11", 1.25, "2.04%"),
                ("2026-12-09", 1.20, "--"),
                ("2026-12-10", 1.22, float("nan")),
            ]),
            FakePerformanceFrame([
                ("2026-12-11", 1.35),
                ("2026-12-09", 1.30),
            ]),
        ]

        response = self.client.get("/v1/funds/001577/performance")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"points": [
            {"date": "2026-12-09", "nav": 1.2, "cumulativeNav": 1.3, "changePercent": None},
            {"date": "2026-12-10", "nav": 1.22, "cumulativeNav": None, "changePercent": None},
            {"date": "2026-12-11", "nav": 1.25, "cumulativeNav": 1.35, "changePercent": 2.04},
        ]})
        self.assertEqual(collect.call_args_list[0].kwargs, {"symbol": "001577", "indicator": "单位净值走势"})
        self.assertEqual(collect.call_args_list[1].kwargs, {"symbol": "001577", "indicator": "累计净值走势"})

    @patch("app.ak.fund_open_fund_info_em")
    def test_keeps_unit_nav_when_cumulative_request_fails(self, collect):
        collect.side_effect = [FakePerformanceFrame([("2026-12-11", 1.25, 2.04)]), RuntimeError("timeout")]
        response = self.client.get("/v1/funds/001577/performance")
        self.assertEqual(response.get_json()["points"], [
            {"date": "2026-12-11", "nav": 1.25, "cumulativeNav": None, "changePercent": 2.04},
        ])

    @patch("app.ak.fund_open_fund_info_em", side_effect=RuntimeError("upstream unavailable"))
    def test_rejects_invalid_code_and_reports_upstream_failure(self, _collect):
        invalid = self.client.get("/v1/funds/abc/performance")
        failed = self.client.get("/v1/funds/001577/performance")

        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(failed.status_code, 502)


if __name__ == "__main__":
    unittest.main()
