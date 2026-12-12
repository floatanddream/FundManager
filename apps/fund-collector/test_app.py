import unittest
from unittest.mock import patch

from app import app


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


if __name__ == "__main__":
    unittest.main()
