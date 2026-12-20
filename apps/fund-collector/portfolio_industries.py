import csv
import logging
import ssl
from datetime import date
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from urllib.request import HTTPSHandler, ProxyHandler, Request, build_opener

import pandas as pd
from akshare.utils.cons import headers as ak_headers


# 申万 2021 版行业代码，三级代码的前四位对应二级行业。
with Path(__file__).with_name("sw-level2.csv").open(encoding="utf-8") as source:
    LEVEL_TWO = {row["行业代码"][:4]: row["二级行业"] for row in csv.DictReader(source)}

CN_CODE_PREFIXES = ("000", "001", "002", "003", "300", "301", "600", "601", "603", "605", "688", "689")
INDUSTRY_URL = "https://www.swsresearch.com/swindex/pdf/SwClass2021/StockClassifyUse_stock.xls"


def _download_history():
    # 只有申万文件直连，不修改进程代理或其他采集请求的证书配置。
    client = build_opener(ProxyHandler({}), HTTPSHandler(context=ssl.create_default_context()))
    request = Request(INDUSTRY_URL, headers={"User-Agent": ak_headers["User-Agent"]})
    with client.open(request, timeout=12) as response:
        return response.read()


@lru_cache(maxsize=1)
def industry_history(today: date):
    """按报告期读取申万二级行业历史分类。"""
    history = {}
    frame = pd.read_excel(BytesIO(_download_history()), dtype={"股票代码": str, "行业代码": str})
    frame["计入日期"] = pd.to_datetime(frame["计入日期"], errors="coerce").dt.date
    rows = frame.dropna(subset=["股票代码", "计入日期", "行业代码"]).sort_values("计入日期", ascending=False)
    for code, start, industry in rows[["股票代码", "计入日期", "行业代码"]].itertuples(index=False, name=None):
        if start <= today:
            history.setdefault(str(code), []).append((start, LEVEL_TWO.get(str(industry)[:4])))
    if not history:
        raise ValueError("申万分类表缺少有效的历史数据")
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
    except Exception as error:
        logging.warning("申万分类表读取失败，保留持仓并等待重试：%s", error)
        return True
    for report, stock in domestic:
        day = date.fromisoformat(report["reportDate"])
        changes = history.get(stock["code"], [])
        stock["industry"] = next((name for start, name in changes if start <= day), None)
    return False


def _is_domestic_stock(code: str) -> bool:
    return len(code) == 6 and code.isdigit() and code.startswith(CN_CODE_PREFIXES)
