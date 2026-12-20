import csv
from datetime import date
from functools import lru_cache
from pathlib import Path

import akshare as ak


# 申万 2021 版行业代码，三级代码的前四位对应二级行业。
with Path(__file__).with_name("sw-level2.csv").open(encoding="utf-8") as source:
    LEVEL_TWO = {row["行业代码"][:4]: row["二级行业"] for row in csv.DictReader(source)}

CN_CODE_PREFIXES = ("000", "001", "002", "003", "300", "301", "600", "601", "603", "605", "688", "689")


@lru_cache(maxsize=1)
def industry_history(today: date):
    """按报告期读取申万二级行业历史分类。"""
    history = {}
    frame = ak.stock_industry_clf_hist_sw().sort_values("start_date", ascending=False)
    for code, start, industry in frame[["symbol", "start_date", "industry_code"]].itertuples(index=False, name=None):
        if isinstance(start, date) and start <= today:
            history.setdefault(str(code), []).append((start, LEVEL_TWO.get(str(industry)[:4])))
    return history


def classify_reports(reports, today: date, overseas: bool = False) -> bool:
    """给境内股票按披露日补充申万二级行业，来源失败时保留原始持仓并请求重试。"""
    domestic = []
    for report in reports:
        for stock in report["stocks"]:
            stock["market"] = "unknown"
            stock["industry"] = None
            if not overseas and _is_domestic_stock(stock["code"]):
                stock["market"] = "CN"
                domestic.append((report, stock))
    if not domestic:
        return False
    try:
        history = industry_history(today)
    except Exception:
        return True
    for report, stock in domestic:
        day = date.fromisoformat(report["reportDate"])
        changes = history.get(stock["code"], [])
        stock["industry"] = next((name for start, name in changes if start <= day), None)
    return False


def _is_domestic_stock(code: str) -> bool:
    return len(code) == 6 and code.isdigit() and code.startswith(CN_CODE_PREFIXES)
