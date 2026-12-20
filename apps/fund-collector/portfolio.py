import json
import logging
import re
from datetime import date, datetime, timedelta, timezone
from math import isfinite

import akshare as ak
import requests
from bs4 import BeautifulSoup
from portfolio_industries import classify_reports


def _percentage(value):
    if value in (None, "---", "--", ""):
        return None
    return float(value.replace("%", "").replace(",", ""))


def allocations(code: str):
    """按表头读取最近十二期，近期图表有明确数值时补齐同日缺项。"""
    response = requests.get(f"https://fundf10.eastmoney.com/zcpz_{code}.html", timeout=10)
    response.raise_for_status()
    html = response.content.decode("utf-8")
    values = {}
    for table in BeautifulSoup(html, "lxml").select("table"):
        headers = [cell.get_text(" ", strip=True) for cell in table.select("tr th")]
        if not {"报告期", "股票占净比", "债券占净比", "现金占净比"}.issubset(headers):
            continue
        for row in table.select("tr"):
            fields = dict(zip(headers, (cell.get_text(" ", strip=True) for cell in row.select("td"))))
            day = fields.get("报告期", "")
            if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", day):
                continue
            values[day] = {
                "reportDate": day,
                "stock": _percentage(fields.get("股票占净比")),
                "bond": _percentage(fields.get("债券占净比")),
                "cash": _percentage(fields.get("现金占净比")),
                "depositaryReceipts": _percentage(fields.get("存托凭证占净比")),
            }
    match = re.search(r"var\s+chartData\s*=\s*(\{.*?\})\s*;", html, re.S)
    if match:
        chart = json.loads(match.group(1))
        for index, day in enumerate(chart["Dates"]):
            row = values.setdefault(day, {"reportDate": day, "stock": None, "bond": None, "cash": None})
            for field, key in (("stock", "GP"), ("bond", "ZQ"), ("cash", "XJ"), ("depositaryReceipts", "CTPZ")):
                if key == "CTPZ" and not chart.get("IsShowCTPZ"):
                    continue
                if row.get(field) is None and index < len(chart.get(key, [])):
                    row[field] = chart[key][index]
    if not values and not match:
        raise ValueError("未找到资产配置表或图表")
    return [values[day] for day in sorted(values, reverse=True)[:12]]


def stock_reports(code: str, assets: list, today: date, overseas: bool = False):
    """读取资产配置对应的历史持仓，按股票、存托凭证区分完整报告。"""
    weights = {row["reportDate"]: row for row in assets}
    reports = []
    retry = False
    years = {day[:4] for day, asset in weights.items() if asset["stock"] or asset.get("depositaryReceipts")}
    for year in sorted(years, reverse=True):
        try:
            frame = ak.fund_portfolio_hold_em(symbol=code, date=year)
        except Exception:
            logging.exception("基金 %s %s 年持仓读取失败", code, year)
            retry = True
            continue
        if frame.empty:
            retry = True
            continue
        for quarter, rows in frame.groupby("季度", sort=False):
            period = re.match(r"(\d{4})年([1-4])季度", str(quarter))
            if not period:
                continue
            suffix = ["03-31", "06-30", "09-30", "12-31"][int(period[2]) - 1]
            day = date.fromisoformat(f"{period[1]}-{suffix}")
            if day > today or day.isoformat() not in weights:
                continue
            stocks = []
            for symbol, name, weight in rows[["股票代码", "股票名称", "占净值比例"]].itertuples(index=False, name=None):
                if not isfinite(weight) or weight <= 0 or not isinstance(symbol, str) or not symbol.strip():
                    continue
                stocks.append({"code": str(symbol).strip(), "name": str(name), "weight": float(weight),
                    "industry": None, "market": "unknown" if overseas else "CN"})
            if not stocks:
                continue
            allocation = weights[day.isoformat()]
            total = sum(item["weight"] for item in stocks)
            expected = allocation["stock"] or 0
            receipts = allocation.get("depositaryReceipts") or 0
            difference = abs(total - expected - receipts)
            full = (suffix in ("06-30", "12-31") and not overseas and allocation["stock"] is not None
                and receipts == 0 and len(rows) < 100 and difference <= (len(stocks) + 1) * 0.005 + 1e-8)
            reports.append({"reportDate": day.isoformat(), "full": full, "stocks": stocks})
    disclosed = {report["reportDate"] for report in reports}
    if any(row["stock"] and day not in disclosed for day, row in weights.items()):
        retry = True
    return sorted(reports, key=lambda item: item["reportDate"], reverse=True), retry


def collect_portfolio(code: str, overseas: bool = False):
    today = datetime.now(timezone(timedelta(hours=8))).date()
    assets = allocations(code)
    try:
        reports, retry = stock_reports(code, assets, today, overseas)
    except Exception:
        logging.exception("基金 %s 持仓穿透暂不可用，保留资产配置", code)
        return {"allocations": assets, "reports": [], "retryHoldings": True}
    retry_industries = classify_reports(reports, today, overseas) if reports else False
    return {
        "allocations": assets, "reports": reports, "retryHoldings": retry,
        "retryIndustries": retry_industries,
    }
