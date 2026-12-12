import csv
import json
import logging
import re
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from math import isfinite
from pathlib import Path

import akshare as ak
import requests


# 申万 2021 版行业代码，三级代码的前四位对应二级行业。
with Path(__file__).with_name("sw-level2.csv").open(encoding="utf-8") as source:
    LEVEL_TWO = {row["行业代码"][:4]: row["二级行业"] for row in csv.DictReader(source)}


@lru_cache(maxsize=1)
def industry_history(today: date):
    """同一北京日期复用股票行业变动表，按报告期而非当前日期匹配行业。"""
    history = {}
    frame = ak.stock_industry_clf_hist_sw().sort_values("start_date", ascending=False)
    for code, start, industry in frame[["symbol", "start_date", "industry_code"]].itertuples(index=False, name=None):
        if isinstance(start, date) and start <= today:
            history.setdefault(str(code), []).append((start, LEVEL_TWO.get(str(industry)[:4])))
    return history


def allocations(code: str):
    """读取天天基金资产配置图中的占净值比例，保留负债造成的合计超过百分之百的情况。"""
    response = requests.get(f"https://fundf10.eastmoney.com/zcpz_{code}.html", timeout=10)
    response.raise_for_status()
    match = re.search(r"var\s+chartData\s*=\s*(\{.*?\})\s*;", response.content.decode("utf-8"), re.S)
    if not match:
        raise ValueError("未找到资产配置数据")
    chart = json.loads(match.group(1))
    return [{
        "reportDate": day, "stock": stock, "bond": bond, "cash": cash
    } for day, stock, bond, cash in zip(chart["Dates"], chart["GP"], chart["ZQ"], chart["XJ"], strict=True)
        if None not in (stock, bond, cash)]


def stock_reports(code: str, assets: list, today: date):
    """保留最近季度和最近能与同期股票占比核对的半年报或年报，缺少分类的股票保留空值。"""
    weights = {row["reportDate"]: row["stock"] for row in assets}
    reports = []
    for year in (today.year, today.year - 1):
        frame = ak.fund_portfolio_hold_em(symbol=code, date=str(year))
        if frame.empty:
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
                stocks.append({"code": symbol.strip(), "name": str(name), "weight": float(weight)})
            if not stocks:
                continue
            # AKShare 每期请求 100 行，触及上限时无法排除截断。低于上限时仅允许披露舍入误差。
            difference = abs(sum(item["weight"] for item in stocks) - weights[day.isoformat()])
            full = suffix in ("06-30", "12-31") and len(rows) < 100 and difference <= (len(stocks) + 1) * 0.005 + 1e-8
            reports.append({"reportDate": day.isoformat(), "full": full, "stocks": stocks})
        if any(report["full"] for report in reports):
            break

    history = industry_history(today) if reports else {}
    selected = []
    for report in sorted(reports, key=lambda item: item["reportDate"], reverse=True):
        if selected and not report["full"]:
            continue
        day = date.fromisoformat(report["reportDate"])
        for stock in report["stocks"]:
            changes = history.get(stock["code"], [])
            stock["industry"] = next((name for start, name in changes if start <= day), None)
        selected.append(report)
        if report["full"]:
            break
    return selected


def collect_portfolio(code: str):
    today = datetime.now(timezone(timedelta(hours=8))).date()
    assets = allocations(code)
    try:
        reports = stock_reports(code, assets, today) if any(row["stock"] for row in assets) else []
    except Exception:
        logging.exception("基金 %s 持仓穿透暂不可用，保留资产配置", code)
        return {"allocations": assets, "reports": [], "retryHoldings": True}
    return {"allocations": assets, "reports": reports}
