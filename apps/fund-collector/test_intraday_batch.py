import unittest
from unittest.mock import patch

from app import app


class IntradayBatchTest(unittest.TestCase):
    def test_batch_preserves_missing_quotes_and_deduplicates_codes(self):
        with patch("app.collect_intraday_batch", return_value={"001577": {"nav": 1.2}, "011609": None}) as collect:
            response = app.test_client().post(
                "/v1/funds/intraday-estimates", json={"fundCodes": ["001577", "011609", "001577"]}
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["estimates"], {"001577": {"nav": 1.2}, "011609": None})
        collect.assert_called_once_with(["001577", "011609"])

    def test_batch_rejects_invalid_codes_and_reports_upstream_failure(self):
        client = app.test_client()
        self.assertEqual(client.post("/v1/funds/intraday-estimates", json={"fundCodes": ["bad"]}).status_code, 400)
        with patch("app.collect_intraday_batch", side_effect=RuntimeError("采集失败")):
            response = client.post("/v1/funds/intraday-estimates", json={"fundCodes": ["001577"]})
        self.assertEqual(response.status_code, 502)


if __name__ == "__main__":
    unittest.main()
