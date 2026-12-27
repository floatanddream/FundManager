from datetime import date, datetime, timedelta, timezone
from math import isfinite
import re

import akshare as ak
import requests
from akshare.utils.http import Push2RateLimitError
from flask import Flask, jsonify, request
from catalog import (
    UpstreamDataError,
    collect_exchange_quotes,
    collect_market_funds,
    collect_market_tags,
    collect_open_quotes,
    collect_ranking_quotes,
    collect_tag_funds,
)
from portfolio import collect_portfolio
from fund_profile import collect_profile, collect_profile_status
from fund_history import collect_daily_bars, collect_etfs, collect_events

INDEX_MAP = {
    "000300": ("沪深300", "sh000300"), "000905": ("中证500", "sh000905"),
    "000852": ("中证1000", "sh000852"), "000001": ("上证指数", "sh000001"),
    "399006": ("创业板指", "sz399006"), "000688": ("科创50", "sh000688"),
    "H11009": ("中证综合债", "H11009"),
}


app = Flask(__name__)


@app.get("/v1/indices/<code>")
def index_history(code: str):
    """中证按区间请求，新浪返回全量后按日期截取，均包含首尾交易日。"""
    if code not in INDEX_MAP:
        return jsonify(message="指数代码暂不支持"), 404
    today = datetime.now(timezone(timedelta(hours=8))).date()
    try:
        start = date.fromisoformat(request.args.get("start", "2002-12-31" if code == "H11009" else "1990-01-01"))
        end = date.fromisoformat(request.args.get("end", today.isoformat()))
        if start > end or end > today:
            raise ValueError
    except ValueError:
        return jsonify(message="请检查指数行情起止日期"), 400
    try:
        if code == "H11009":
            frame = ak.index_hist_csindex(symbol=code, start_date=start.strftime("%Y%m%d"), end_date=end.strftime("%Y%m%d"))
            frame = frame.rename(columns={"日期": "date", "收盘": "close"})
        else:
            frame = ak.index_zh_daily_sina(symbol=INDEX_MAP[code][1])
        rows = []
        for day, close in frame[["date", "close"]].itertuples(index=False, name=None):
            if start <= day <= end:
                if not isfinite(close) or close <= 0:
                    raise UpstreamDataError("指数收盘点位无效")
                rows.append({"date": day.isoformat(), "close": float(close)})
        return jsonify(code=code, name=INDEX_MAP[code][0], points=rows)
    except Exception:
        app.logger.exception("获取指数 %s 历史行情失败", code)
        return jsonify(message="指数历史行情暂时无法获取"), 502


INTRADAY_ESTIMATE_URL = "https://fundcomapi.eastmoney.com/mm/newCore/FundValuationLast"


# 休市范围来自上交所年度通知，年份仅在官方公告已发布后纳入。
EXCHANGE_HOLIDAY_RANGES: dict[int, tuple[tuple[str, str], ...]] = {
    2025: (
        ("2025-01-01", "2025-01-01"),
        ("2025-01-28", "2025-02-04"),
        ("2025-04-04", "2025-04-06"),
        ("2025-05-01", "2025-05-05"),
        ("2025-05-31", "2025-06-02"),
        ("2025-10-01", "2025-10-08"),
    ),
    2026: (
        ("2026-01-01", "2026-01-03"),
        ("2026-02-15", "2026-02-23"),
        ("2026-04-04", "2026-04-06"),
        ("2026-05-01", "2026-05-05"),
        ("2026-06-19", "2026-06-21"),
        ("2026-09-25", "2026-09-27"),
        ("2026-10-01", "2026-10-07"),
    ),
}


def collect_trading_days(start: date, end: date) -> list[str] | None:
    """根据已发布的上交所年度休市安排生成交易日；未覆盖年份返回 None。"""
    if any(year not in EXCHANGE_HOLIDAY_RANGES for year in range(start.year, end.year + 1)):
        return None

    holidays: set[date] = set()
    for year in range(start.year, end.year + 1):
        for range_start, range_end in EXCHANGE_HOLIDAY_RANGES[year]:
            day = date.fromisoformat(range_start)
            last_day = date.fromisoformat(range_end)
            while day <= last_day:
                holidays.add(day)
                day += timedelta(days=1)

    dates = []
    day = start
    while day <= end:
        if day.weekday() < 5 and day not in holidays:
            dates.append(day.isoformat())
        day += timedelta(days=1)
    return dates


def collect_confirmed_nav(fund_code: str) -> dict[str, str | float] | None:
    navs = collect_nav_history(fund_code)
    return navs[-1] if navs else None


def collect_nav_history(fund_code: str, start: date | None = None, end: date | None = None) -> list[dict[str, str | float]]:
    """获取基金确认单位净值历史，可按净值日期筛选。"""
    frame = ak.fund_open_fund_info_em(symbol=fund_code, indicator="单位净值走势")
    if frame.empty:
        return []

    candidates = frame[["净值日期", "单位净值"]].dropna()
    navs = []
    for day, value in candidates.itertuples(index=False, name=None):
        try:
            nav_date = date.fromisoformat(str(day)[:10])
            nav = float(value)
        except (TypeError, ValueError):
            continue
        if not isfinite(nav) or nav <= 0 or (start and nav_date < start) or (end and nav_date > end):
            continue
        navs.append({"fundCode": fund_code, "navDate": nav_date.isoformat(), "nav": nav})

    return sorted(navs, key=lambda item: str(item["navDate"]))


def collect_fund_performance(fund_code: str) -> list[dict[str, str | float | None]]:
    """获取完整单位净值、累计净值和平台日增长率，按净值日期升序合并。"""
    nav_frame = ak.fund_open_fund_info_em(symbol=fund_code, indicator="单位净值走势")
    if nav_frame.empty:
        return []
    try:
        cumulative_frame = ak.fund_open_fund_info_em(symbol=fund_code, indicator="累计净值走势")
    except Exception:
        app.logger.warning("基金 %s 的累计净值暂不可用，保留单位净值", fund_code, exc_info=True)
        cumulative_frame = None

    cumulative_values: dict[str, float] = {}
    if cumulative_frame is not None and not cumulative_frame.empty:
        for day, value in cumulative_frame[["净值日期", "累计净值"]].itertuples(index=False, name=None):
            parsed_day = parse_performance_date(day)
            parsed_value = parse_performance_number(value)
            if parsed_day and parsed_value is not None and parsed_value > 0:
                cumulative_values[parsed_day] = parsed_value

    points = []
    for day, nav, change_percent in nav_frame[
        ["净值日期", "单位净值", "日增长率"]
    ].itertuples(index=False, name=None):
        parsed_day = parse_performance_date(day)
        parsed_nav = parse_performance_number(nav)
        parsed_change = parse_performance_number(change_percent)
        if not parsed_day or parsed_nav is None or parsed_nav <= 0:
            continue
        points.append({
            "date": parsed_day,
            "nav": parsed_nav,
            "cumulativeNav": cumulative_values.get(parsed_day),
            "changePercent": parsed_change,
        })

    return sorted(points, key=lambda item: str(item["date"]))


def collect_fund_industries(fund_code: str) -> dict[str, str | list[dict[str, str | float]] | None]:
    """获取最新可用年度的基金行业配置，保留最新报告期并按权重降序排列。"""
    current_year = datetime.now(timezone(timedelta(hours=8))).year
    for report_year in (current_year, current_year - 1):
        try:
            frame = ak.fund_portfolio_industry_allocation_em(symbol=fund_code, date=str(report_year))
        except ValueError as error:
            # AKShare 在该年未披露时只生成序号列，给空表设置列名会失败。
            if not str(error).startswith("Length mismatch: Expected axis has 1 elements,"):
                raise
            continue
        if frame.empty:
            continue

        rows = []
        for report_date_value, name_value, weight_value in frame[
            ["截止时间", "行业类别", "占净值比例"]
        ].itertuples(index=False, name=None):
            report_date = parse_performance_date(report_date_value)
            name = name_value.strip() if isinstance(name_value, str) else ""
            weight = parse_performance_number(weight_value)
            if not report_date or not name or name in {"合计", "总计", "未分类", "未知", "--"} or weight is None or weight <= 0:
                continue
            rows.append((report_date, name, weight))

        if not rows:
            continue

        latest_date = max(row[0] for row in rows)
        latest_industries: dict[str, float] = {}
        for report_date, name, weight in rows:
            if report_date == latest_date:
                latest_industries[name] = weight

        if latest_industries:
            industries = [
                {"name": name, "weight": weight}
                for name, weight in sorted(latest_industries.items(), key=lambda item: (-item[1], item[0]))
            ]
            return {"reportDate": latest_date, "industries": industries}

    return {"reportDate": None, "industries": []}


# 把 AKShare 的日期类型统一为接口使用的 ISO 日历日期。
def parse_performance_date(value: object) -> str | None:
    try:
        return date.fromisoformat(str(value)[:10]).isoformat()
    except ValueError:
        return None


# 将缺失、非数值或无穷值转换为空值。
def parse_performance_number(value: object) -> float | None:
    if isinstance(value, str):
        value = value.strip().removesuffix("%")
        if not value or value == "--":
            return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if isfinite(number) else None


def collect_intraday_estimate(fund_code: str) -> dict[str, str | float] | None:
    return collect_intraday_batch([fund_code])[fund_code]


def collect_intraday_batch(codes: list[str]) -> dict[str, dict | None]:
    response = requests.get(
        INTRADAY_ESTIMATE_URL,
        params={
            "FCODES": ",".join(codes),
            "FIELDS": "FCODE,GSZZL,GZTIME,GSZ",
        },
        timeout=10,
    )
    response.raise_for_status()
    rows = response.json().get("data")
    if not isinstance(rows, list):
        raise ValueError("估值数据格式无效")

    if not all(isinstance(item, dict) for item in rows):
        raise ValueError("估值数据格式无效")

    by_code = {item.get("FCODE"): item for item in rows}
    return {code: parse_intraday_row(code, by_code.get(code)) for code in codes}


def parse_intraday_row(fund_code: str, row: dict | None) -> dict[str, str | float] | None:
    if row is None or row.get("GZTIME") is None or row.get("GSZ") is None or row.get("GSZZL") is None:
        return None

    try:
        source_time = datetime.strptime(row["GZTIME"], "%Y-%m-%d %H:%M")
        nav = float(row["GSZ"])
        change_percent = float(row["GSZZL"])
    except (TypeError, ValueError):
        return None
    if not isfinite(nav) or nav <= 0 or not isfinite(change_percent):
        return None

    source_time = source_time.replace(tzinfo=timezone(timedelta(hours=8)))
    estimated_at = source_time.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    return {
        "fundCode": fund_code,
        "tradeDate": source_time.date().isoformat(),
        "estimatedAt": estimated_at,
        "nav": nav,
        "changePercent": change_percent,
    }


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


@app.get("/v1/funds/<fund_code>/nav-history")
def nav_history(fund_code: str):
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码必须是六位数字"), 400

    start_text = request.args.get("startDate")
    end_text = request.args.get("endDate")
    if not start_text or not end_text or len(start_text) != 10 or len(end_text) != 10:
        return jsonify(message="开始日期和结束日期必须为 YYYY-MM-DD 格式"), 400

    try:
        start = date.fromisoformat(start_text)
        end = date.fromisoformat(end_text)
    except ValueError:
        return jsonify(message="开始日期和结束日期必须为 YYYY-MM-DD 格式"), 400
    if start > end:
        return jsonify(message="开始日期不能晚于结束日期"), 400

    try:
        navs = collect_nav_history(fund_code, start, end)
    except Exception:
        app.logger.exception("获取基金 %s 的历史净值失败", fund_code)
        return jsonify(message="历史净值暂时无法获取"), 502

    return jsonify(navs=navs)


@app.get("/v1/funds/<fund_code>/performance")
def fund_performance(fund_code: str):
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码必须是六位数字"), 400

    try:
        points = collect_fund_performance(fund_code)
    except Exception:
        app.logger.exception("获取基金 %s 的历史表现失败", fund_code)
        return jsonify(message="基金历史表现暂时无法获取"), 502

    return jsonify(points=points)


@app.get("/v1/funds/<fund_code>/portfolio")
def fund_portfolio(fund_code: str):
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码应为六位数字"), 400
    try:
        overseas = request.args.get("overseas", "0")
        if overseas not in ("0", "1"):
            return jsonify(message="overseas 参数只接受 0 或 1"), 400
        return jsonify(collect_portfolio(fund_code, overseas == "1"))
    except Exception:
        app.logger.exception("获取基金 %s 的资产配置和股票持仓失败", fund_code)
        return jsonify(message="暂时无法获取基金资产配置和股票持仓"), 502


@app.get("/v1/funds/<fund_code>/industries")
def fund_industries(fund_code: str):
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码必须是六位数字"), 400

    try:
        data = collect_fund_industries(fund_code)
    except Exception:
        app.logger.exception("获取基金 %s 的行业配置失败", fund_code)
        return jsonify(message="基金行业配置暂时无法获取"), 502

    return jsonify(data)


@app.get("/v1/market/trading-days")
def trading_days():
    start_text = request.args.get("start")
    end_text = request.args.get("end")
    current_year = datetime.now(timezone(timedelta(hours=8))).year

    if (start_text and len(start_text) != 10) or (end_text and len(end_text) != 10):
        return jsonify(message="日期必须为 YYYY-MM-DD 格式"), 400

    try:
        end_filter = date.fromisoformat(end_text) if end_text else None
        start = date.fromisoformat(start_text) if start_text else date(end_filter.year if end_filter else current_year, 1, 1)
        end = date.fromisoformat(end_text) if end_text else date(start.year, 12, 31)
    except ValueError:
        return jsonify(message="日期必须为 YYYY-MM-DD 格式"), 400

    if start > end:
        return jsonify(message="开始日期不能晚于结束日期"), 400

    dates = collect_trading_days(start, end)
    if dates is None:
        return jsonify(message="交易日历暂未覆盖请求日期"), 503
    return jsonify(dates=dates)


@app.get("/v1/funds/<fund_code>/intraday-estimate")
def intraday_estimate(fund_code: str):
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码必须是六位数字"), 400

    try:
        estimate = collect_intraday_estimate(fund_code)
    except Exception:
        app.logger.exception("获取基金 %s 的盘中估值失败", fund_code)
        return jsonify(message="盘中估值暂时无法获取"), 502

    return jsonify(estimate=estimate)


@app.post("/v1/funds/intraday-estimates")
def intraday_estimates():
    payload = request.get_json(silent=True)
    codes = payload.get("fundCodes") if isinstance(payload, dict) else None
    if not isinstance(codes, list) or not 1 <= len(codes) <= 50 or any(
        not isinstance(code, str) or not re.fullmatch(r"[0-9]{6}", code) for code in codes
    ):
        return jsonify(message="请提供 1 至 50 个六位基金代码"), 400
    try:
        estimates = collect_intraday_batch(list(dict.fromkeys(codes)))
    except Exception:
        app.logger.exception("批量获取盘中估值失败")
        return jsonify(message="盘中估值暂时无法获取"), 502
    return jsonify(estimates=estimates)


def _market_response(collector, *args):
    try:
        return jsonify(collector(*args))
    except Push2RateLimitError:
        return jsonify(message="东方财富行情请求受限，请稍后重试"), 429
    except UpstreamDataError:
        app.logger.exception("市场数据源返回无效数据")
        return jsonify(message="市场数据源返回的数据格式无效"), 422
    except requests.exceptions.HTTPError as error:
        status = error.response.status_code if error.response is not None else 502
        if status == 429:
            return jsonify(message="市场数据源请求过于频繁，请稍后重试"), 429
        app.logger.warning("市场数据源 HTTP 请求失败", exc_info=True)
        return jsonify(message="市场数据源暂时无法访问"), 502
    except (requests.exceptions.Timeout, requests.exceptions.ConnectionError):
        app.logger.warning("市场数据源暂时不可用", exc_info=True)
        return jsonify(message="市场数据源暂时不可用"), 503
    except Exception:
        app.logger.exception("读取市场数据失败")
        return jsonify(message="市场数据暂时无法获取"), 502


@app.get("/v1/funds/<fund_code>/profile")
@app.get("/v1/funds/<fund_code>/profile/status")
def fund_profile(fund_code: str):
    """按基金代码分别读取基础档案或平台风险与交易状态。"""
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码须为六位数字"), 400
    collector = collect_profile_status if request.path.endswith("/status") else collect_profile
    return _market_response(collector, fund_code)


@app.get("/v1/market/etfs")
def market_etfs():
    """用最近已收盘的交易日查询上海名单，避免周末和盘中空表。"""
    now = datetime.now(timezone(timedelta(hours=8)))
    end = now.date() if now.hour >= 18 else now.date() - timedelta(days=1)
    days = collect_trading_days(max(date(min(EXCHANGE_HOLIDAY_RANGES), 1, 1), end - timedelta(days=20)), end)
    if not days:
        return jsonify(message="无法确定 ETF 名单的统计日期"), 503
    return _market_response(collect_etfs, date.fromisoformat(days[-1]))


@app.get("/v1/funds/<fund_code>/events")
def fund_events(fund_code: str):
    """查询公开分红及份额折算记录，包含未来已公告事件。"""
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码须为六位数字"), 400
    return _market_response(collect_events, fund_code)


@app.get("/v1/funds/<fund_code>/klines")
def fund_klines(fund_code: str):
    """按闭区间采集已收盘的 ETF 日线，调用前由后端核对 ETF 名单。"""
    if not re.fullmatch(r"[0-9]{6}", fund_code):
        return jsonify(message="基金代码须为六位数字"), 400
    try:
        start = date.fromisoformat(request.args["start"])
        end = date.fromisoformat(request.args["end"])
    except (KeyError, ValueError):
        return jsonify(message="起止日期必须为 YYYY-MM-DD 格式"), 400
    now = datetime.now(timezone(timedelta(hours=8)))
    if start > end or end > now.date() or (end == now.date() and now.hour < 16):
        return jsonify(message="请选择已收盘的有效日期区间"), 400
    source = request.args.get("source", "eastmoney")
    market = request.args.get("market")
    if source not in ("eastmoney", "sina") or (source == "sina" and market not in ("SH", "SZ")):
        return jsonify(message="日线来源无效或缺少新浪行情所需的上市市场"), 400
    return _market_response(collect_daily_bars, fund_code, start, end, source, market)


@app.get("/v1/market/funds")
def market_funds():
    """读取全市场基金代码、名称、类型和拼音搜索字段。"""
    return _market_response(collect_market_funds)


@app.get("/v1/market/quotes/open")
def open_market_quotes():
    """读取全市场开放式基金最新有效单位净值。"""
    return _market_response(collect_open_quotes)


@app.get("/v1/market/quotes/exchange")
def exchange_market_quotes():
    """读取全市场场内基金最新有效单位净值。"""
    return _market_response(collect_exchange_quotes)


@app.get("/v1/market/quotes/ranking")
def ranking_market_quotes():
    """读取开放式基金排行中的最新净值，作为目录净值的补充来源。"""
    return _market_response(collect_ranking_quotes)


@app.get("/v1/market/tags")
def market_tags():
    """读取天天基金提供的行业和概念标签目录。"""
    return _market_response(collect_market_tags)


@app.get("/v1/market/tags/<tag_code>/funds")
def market_tag_funds(tag_code: str):
    """分页读取行业或概念标签对应的基金代码及总数。"""
    if not re.fullmatch(r"BK[0-9]{6}", tag_code):
        return jsonify(message="行业或概念标签代码格式无效"), 400

    page_text = request.args.get("page", "1")
    page_size_text = request.args.get("pageSize", "500")
    if not page_text.isdecimal() or not page_size_text.isdecimal():
        return jsonify(message="分页参数必须为正整数"), 400
    page = int(page_text)
    page_size = int(page_size_text)
    if page < 1 or page_size < 1 or page_size > 500:
        return jsonify(message="分页参数超出允许范围"), 400
    return _market_response(collect_tag_funds, tag_code, page, page_size)
