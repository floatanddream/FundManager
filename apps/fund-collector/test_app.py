from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import patch

import pandas as pd
from requests import HTTPError, Response, Timeout

from app import app
from catalog import UpstreamDataError, _latest_dated_quotes, collect_tag_funds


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


class FakeIndustryFrame:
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


class FundIndustryRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    @patch("app.ak.fund_portfolio_industry_allocation_em")
    def test_returns_only_latest_report_sorted_and_deduplicated(self, collect):
        year = datetime.now(timezone(timedelta(hours=8))).year
        collect.side_effect = [
            FakeIndustryFrame([
                ("2026-06-30", "制造业", 50),
                ("2026-09-30", "电力设备", 22.23),
                ("2026-09-30", "制造业", 45.58),
                ("2026-09-30", "合计", 100),
                ("2026-09-30", "电力设备", 22.23),
            ])
        ]

        response = self.client.get("/v1/funds/001577/industries")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {
            "reportDate": "2026-09-30",
            "industries": [
                {"name": "制造业", "weight": 45.58},
                {"name": "电力设备", "weight": 22.23},
            ],
        })
        collect.assert_called_once_with(symbol="001577", date=str(year))

    @patch("app.ak.fund_portfolio_industry_allocation_em")
    def test_uses_previous_year_if_current_year_has_no_report(self, collect):
        year = datetime.now(timezone(timedelta(hours=8))).year
        collect.side_effect = [
            ValueError("Length mismatch: Expected axis has 1 elements, new values have 17 elements"),
            FakeIndustryFrame([("2025-09-30", "制造业", "12.5")]),
        ]

        response = self.client.get("/v1/funds/001577/industries")

        self.assertEqual(response.get_json(), {
            "reportDate": "2025-09-30",
            "industries": [{"name": "制造业", "weight": 12.5}],
        })
        self.assertEqual(collect.call_args_list[0].kwargs["date"], str(year))
        self.assertEqual(collect.call_args_list[1].kwargs["date"], str(year - 1))

    @patch("app.ak.fund_portfolio_industry_allocation_em", return_value=FakeIndustryFrame([]))
    def test_returns_empty_when_both_years_have_no_report(self, _collect):
        response = self.client.get("/v1/funds/001577/industries")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"reportDate": None, "industries": []})

    @patch("app.ak.fund_portfolio_industry_allocation_em", side_effect=RuntimeError("upstream unavailable"))
    def test_rejects_invalid_code_and_reports_upstream_failure(self, _collect):
        invalid = self.client.get("/v1/funds/abc/industries")
        failed = self.client.get("/v1/funds/001577/industries")

        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(failed.status_code, 502)


class FundProfileRouteTest(unittest.TestCase):
    @patch("fund_profile.requests.get")
    def test_profile_keeps_managers_and_dated_asset_size(self, get):
        get.return_value.content = """
            <table><tr><th>基金代码</th><td>000198（前端）</td><th>基金全称</th><td>天弘余额宝货币市场基金</td></tr>
            <tr><th>基金经理人</th><td><a>刘莹</a>、<a>王昌俊</a>、<a>田瑶</a></td></tr>
            <tr><th>净资产规模</th><td>6,451.36亿元（截止至：2026年09月30日）</td></tr></table>
        """.encode()
        result = app.test_client().get("/v1/funds/000198/profile").get_json()
        self.assertEqual(result["managers"], ["刘莹", "王昌俊", "田瑶"])
        self.assertEqual(result["netAssetsYi"], 6451.36)
        self.assertEqual(result["reportDate"], "2026-09-30")

    @patch("fund_profile.requests.get")
    def test_etf_has_exchange_status_without_inferred_risk(self, get):
        get.return_value.content = """
            <title>沪深300ETF华泰柏瑞(510300)</title>
            <div><span>交易状态：</span><span class="staticCell">场内交易</span><span class="staticCell"></span></div>
            <a>基金产品风险等级公告</a>
        """.encode()
        result = app.test_client().get("/v1/funds/510300/profile/status").get_json()
        self.assertEqual(result["tradingStatus"], ["场内交易"])
        self.assertIsNone(result["riskLabel"])


class MarketCatalogRouteTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_market_endpoints_return_their_declared_payloads(self):
        with (
            patch("app.collect_market_funds", return_value={"items": [{
                "fundCode": "001577",
                "fundName": "嘉实",
                "fundType": None,
                "pinyin": None,
                "pinyinAbbr": None,
            }]}),
            patch("app.collect_open_quotes", return_value={"items": [{
                "fundCode": "001577",
                "navDate": "2026-12-11",
                "nav": 1.2,
                "cumulativeNav": None,
                "dailyChangePercent": None,
            }]}),
            patch("app.collect_exchange_quotes", return_value={"items": []}),
            patch("app.collect_ranking_quotes", return_value={"items": []}),
            patch("app.collect_market_tags", return_value={"items": [{
                "tagCode": "BK000096",
                "tagName": "医药制造",
                "category": "industry",
            }]}),
            patch("app.collect_tag_funds", return_value={
                "tagCode": "BK000096",
                "page": 1,
                "pageSize": 500,
                "total": 1,
                "fundCodes": ["001577"],
            }),
        ):
            responses = [
                self.client.get("/v1/market/funds"),
                self.client.get("/v1/market/quotes/open"),
                self.client.get("/v1/market/quotes/exchange"),
                self.client.get("/v1/market/quotes/ranking"),
                self.client.get("/v1/market/tags"),
                self.client.get("/v1/market/tags/BK000096/funds?page=1&pageSize=500"),
            ]

        self.assertTrue(all(response.status_code == 200 for response in responses))
        self.assertEqual(responses[0].get_json()["items"][0]["fundCode"], "001577")
        self.assertEqual(responses[1].get_json()["items"][0]["navDate"], "2026-12-11")
        self.assertEqual(responses[4].get_json()["items"][0]["category"], "industry")
        self.assertEqual(responses[5].get_json()["fundCodes"], ["001577"])

    def test_rejects_bad_pagination_and_classifies_upstream_responses(self):
        invalid_page = self.client.get("/v1/market/tags/BK000096/funds?page=0")
        invalid_tag = self.client.get("/v1/market/tags/not-a-tag/funds")
        with patch("app.collect_market_funds", side_effect=UpstreamDataError("bad source data")):
            invalid_upstream_data = self.client.get("/v1/market/funds")
        with patch("app.collect_market_funds", side_effect=Timeout()):
            temporary_failure = self.client.get("/v1/market/funds")
        rate_limit_response = Response()
        rate_limit_response.status_code = 429
        rate_limit_error = HTTPError(response=rate_limit_response)
        with patch("app.collect_market_funds", side_effect=rate_limit_error):
            rate_limited = self.client.get("/v1/market/funds")

        self.assertEqual(invalid_page.status_code, 400)
        self.assertEqual(invalid_tag.status_code, 400)
        self.assertEqual(invalid_upstream_data.status_code, 422)
        self.assertEqual(temporary_failure.status_code, 503)
        self.assertEqual(rate_limited.status_code, 429)

    @patch("catalog.requests.get")
    def test_validates_tag_upstream_pagination_before_returning_funds(self, get):
        get.return_value.json.return_value = {
            "ErrCode": 0,
            "TotalCount": 1,
            "PageIndex": 1,
            "PageSize": 500,
            "Data": [{"FCODE": "001577"}],
        }
        result = collect_tag_funds("BK000096", 1, 500)

        self.assertEqual(result["fundCodes"], ["001577"])
        get.return_value.json.return_value.update(TotalCount=0, Data=None)
        self.assertEqual(collect_tag_funds("BK000108", 1, 500)["fundCodes"], [])
        get.return_value.json.return_value["PageIndex"] = 2
        with self.assertRaises(UpstreamDataError):
            collect_tag_funds("BK000096", 1, 500)

    def test_falls_back_to_previous_nav_without_reusing_newer_change_percent(self):
        frame = pd.DataFrame([{
            "基金代码": "001577",
            "2026-12-11-单位净值": float("nan"),
            "2026-12-10-单位净值": 1.2,
            "2026-12-10-累计净值": 1.5,
            "日增长率": 2.4,
        }])

        result = _latest_dated_quotes(frame, "基金代码", "日增长率")

        self.assertEqual(result, [{
            "fundCode": "001577",
            "navDate": "2026-12-10",
            "nav": 1.2,
            "cumulativeNav": 1.5,
            "dailyChangePercent": None,
        }])


if __name__ == "__main__":
    unittest.main()
