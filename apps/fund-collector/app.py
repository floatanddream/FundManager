from datetime import date
from math import isfinite
import re

import akshare as ak
from flask import Flask, jsonify


app = Flask(__name__)


def collect_confirmed_nav(fund_code: str) -> dict[str, str | float] | None:
    frame = ak.fund_open_fund_info_em(symbol=fund_code, indicator="单位净值走势")
    if frame.empty:
        return None

    candidates = frame[["净值日期", "单位净值"]].dropna()
    latest_date = None
    latest_nav = None
    for day, value in candidates.itertuples(index=False, name=None):
        try:
            nav_date = date.fromisoformat(str(day)[:10])
            nav = float(value)
        except (TypeError, ValueError):
            continue
        if isfinite(nav) and nav > 0 and (latest_date is None or nav_date >= latest_date):
            latest_date, latest_nav = nav_date, nav

    if latest_date is None or latest_nav is None:
        return None
    return {"fundCode": fund_code, "navDate": latest_date.isoformat(), "nav": latest_nav}


@app.get("/v1/funds/<fund_code>/confirmed-nav")
def confirmed_nav(fund_code: str):
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码必须是六位数字"), 400

    try:
        quote = collect_confirmed_nav(fund_code)
    except Exception:
        app.logger.exception("获取基金 %s 的确认净值失败", fund_code)
        return jsonify(message="确认净值暂时无法获取"), 502

    return jsonify(quote=quote)
