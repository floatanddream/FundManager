from datetime import date
from decimal import Decimal
from io import StringIO
from math import isfinite
import re

import akshare as ak
import pandas as pd
import requests

from catalog import UpstreamDataError


def _day(value):
    return date.fromisoformat(str(value)).isoformat()


def _rows(tables, column, empty_message):
    for table in tables:
        if column not in table.columns or table.empty:
            continue
        if len(table) == 1 and table.iloc[0, 0] == empty_message:
            return []
        return table.to_dict("records")
    raise UpstreamDataError(f"未找到包含{column}的公告表格")


def collect_events(code: str) -> dict:
    """保留公告原日期，分红统一为每份人民币金额。"""
    # 两张表在同一页，单次读取以保证分红与折算来自同一份响应。
    response = requests.get(f"https://fundf10.eastmoney.com/fhsp_{code}.html", timeout=15)
    response.raise_for_status()
    tables = pd.read_html(StringIO(response.text))
    dividends = []
    splits = []
    for row in _rows(tables, "每10份分红", "暂无分红信息!"):
        match = re.fullmatch(r"每10份派现金(\d+(?:\.\d+)?)元", str(row["每10份分红"]).strip())
        if not match or Decimal(match[1]) <= 0:
            raise UpstreamDataError("无法确认每十份分红金额")
        paid = row["分红发放日"]
        dividends.append({
            "recordDate": _day(row["权益登记日"]),
            "exDate": _day(row["除息日"]),
            "paymentDate": None if pd.isna(paid) or paid in ("-", "---") else _day(paid),
            "cashPerShare": float(Decimal(match[1]) / 10),
        })
    for row in _rows(tables, "拆分折算比例", "暂无拆分信息!"):
        ratio = str(row["拆分折算比例"]).strip()
        if not re.fullmatch(r"1:\d+(?:\.\d+)?", ratio) or Decimal(ratio[2:]) <= 0:
            raise UpstreamDataError("无法确认份额折算比例")
        splits.append({"date": _day(row["拆分折算日"]), "kind": row["拆分类型"], "ratio": ratio})
    return {"fundCode": code, "dividends": dividends, "splits": splits}


def collect_etfs(day: date) -> dict:
    """上海按统计日读取，深圳排除同表中的 LOF 和不动产基金。"""
    sh = ak.fund_etf_scale_sse(date=day.strftime("%Y%m%d"))
    sz = ak.fund_etf_scale_szse()
    sz = sz[sz["基金类别"] == "ETF"]
    if len(sh) < 500 or len(sz) < 500 or set(sh["统计日期"]) != {day}:
        raise UpstreamDataError("沪深 ETF 名单不完整或统计日期不匹配")
    items = [{"fundCode": str(code), "market": market}
             for market, frame in (("SH", sh), ("SZ", sz)) for code in frame["基金代码"]]
    if len({item["fundCode"] for item in items}) != len(items):
        raise UpstreamDataError("ETF 名单代码重复")
    return {"items": items}


def collect_daily_bars(code: str, start: date, end: date, source: str, market: str | None) -> dict:
    """按指定来源读取不复权日线，新浪的份数换算为手，保留不足一手的部分。"""
    if source == "sina":
        frame = ak.fund_etf_hist_sina(symbol=market.lower() + code)
        frame = frame.rename(columns={"date": "日期", "open": "开盘", "close": "收盘", "high": "最高",
                                      "low": "最低", "volume": "成交量", "amount": "成交额"})
        frame = frame[frame["日期"].between(start, end)]
    else:
        frame = ak.fund_etf_hist_em(symbol=code, period="daily", adjust="",
                                    start_date=start.strftime("%Y%m%d"), end_date=end.strftime("%Y%m%d"))
    if frame.empty:
        raise UpstreamDataError("未获取到 ETF 日线")
    bars = []
    for row in frame.to_dict("records"):
        prices = [float(row[key]) for key in ("开盘", "最高", "最低", "收盘")]
        if not all(isfinite(price) and price > 0 for price in prices):
            raise UpstreamDataError("ETF 成交价无效")
        volume, amount = float(row["成交量"]), float(row["成交额"])
        lots = volume / 100 if source == "sina" else volume
        bars.append({
            "date": _day(row["日期"]), "open": prices[0], "high": prices[1], "low": prices[2], "close": prices[3],
            "volumeLots": lots if volume.is_integer() and volume > 0 else None,
            "amount": amount if isfinite(amount) and amount > 0 else None,
        })
    return {"fundCode": code, "source": source, "adjust": "none", "bars": bars}
