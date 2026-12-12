from datetime import date
import re
from math import isfinite

import akshare as ak
import requests


THEME_API_BASE_URL = "https://api.fund.eastmoney.com/ZTJJ"
THEME_REFERER = "https://fund.eastmoney.com/ztjj/default.html"
FUND_CODE_PATTERN = re.compile(r"^[0-9]{6}$")
DATE_NAV_PATTERN = re.compile(r"^([0-9]{4}-[0-9]{2}-[0-9]{2})-单位净值$")
DATE_CUMULATIVE_PATTERN = re.compile(r"^([0-9]{4}-[0-9]{2}-[0-9]{2})-累计净值$")
TAG_CODE_PATTERN = re.compile(r"^BK[0-9]{6}$")
MIN_FUND_DIRECTORY_ROWS = 10000
MIN_OPEN_QUOTE_ROWS = 10000
MIN_EXCHANGE_QUOTE_ROWS = 500
MIN_RANKING_QUOTE_ROWS = 10000
MIN_MARKET_TAGS = 50


class UpstreamDataError(ValueError):
    """上游接口成功响应了无效或不完整的数据。"""


def collect_market_funds() -> dict:
    """读取基金目录，保留六位代码、基金类型和拼音搜索字段。"""
    frame = ak.fund_name_em()
    required = ["基金代码", "基金简称", "基金类型", "拼音全称", "拼音缩写"]
    if len(frame) < MIN_FUND_DIRECTORY_ROWS or any(column not in frame.columns for column in required):
        raise UpstreamDataError("基金目录为空或字段不完整")

    items = []
    for code, name, fund_type, pinyin, pinyin_abbr in frame[required].itertuples(index=False, name=None):
        fund_code = _text(code)
        fund_name = _text(name)
        if not fund_code or not FUND_CODE_PATTERN.fullmatch(fund_code) or not fund_name:
            continue
        items.append({
            "fundCode": fund_code,
            "fundName": fund_name,
            "fundType": _text(fund_type),
            "pinyin": _text(pinyin),
            "pinyinAbbr": _text(pinyin_abbr),
        })

    if len(items) < MIN_FUND_DIRECTORY_ROWS:
        raise UpstreamDataError("基金目录有效记录不足")
    return {"items": _unique_by_code(items)}


def collect_open_quotes() -> dict:
    """读取全市场开放式基金净值，每只基金只保留最近有效日期。"""
    frame = ak.fund_open_nav_em()
    if len(frame) < MIN_OPEN_QUOTE_ROWS:
        raise UpstreamDataError("开放式基金净值为空")
    items = _latest_dated_quotes(
        frame,
        code_column="基金代码",
        change_column="日增长率",
    )
    if len(items) < MIN_OPEN_QUOTE_ROWS:
        raise UpstreamDataError("开放式基金净值有效记录不足")
    return {"items": items}


def collect_exchange_quotes() -> dict:
    """读取全市场场内基金净值，每只基金只保留最近有效日期。"""
    frame = ak.fund_exchange_nav_em()
    if len(frame) < MIN_EXCHANGE_QUOTE_ROWS:
        raise UpstreamDataError("场内基金净值为空")
    items = _latest_dated_quotes(
        frame,
        code_column="基金代码",
        change_column="增长率",
    )
    if len(items) < MIN_EXCHANGE_QUOTE_ROWS:
        raise UpstreamDataError("场内基金净值有效记录不足")
    return {"items": items}


def collect_ranking_quotes() -> dict:
    """读取开放式基金排行作为补充，净值和涨幅沿用排行中的同一日期。"""
    frame = ak.fund_open_fund_rank_em(symbol="全部")
    if len(frame) < MIN_RANKING_QUOTE_ROWS:
        raise UpstreamDataError("开放式基金排行为空")
    required = ["基金代码", "日期", "单位净值", "累计净值", "日增长率"]
    if any(column not in frame.columns for column in required):
        raise UpstreamDataError("开放式基金排行字段不完整")

    latest: dict[str, dict] = {}
    for code, nav_date, nav, cumulative_nav, change in frame[required].itertuples(index=False, name=None):
        fund_code = _valid_code(code)
        parsed_date = _date(nav_date)
        parsed_nav = _number(nav)
        if not fund_code or not parsed_date or parsed_nav is None or parsed_nav <= 0:
            continue
        quote = {
            "fundCode": fund_code,
            "navDate": parsed_date,
            "nav": parsed_nav,
            "cumulativeNav": _positive_number(cumulative_nav),
            "dailyChangePercent": _number(change),
        }
        current = latest.get(fund_code)
        if current is None or parsed_date > current["navDate"]:
            latest[fund_code] = quote
        elif parsed_date == current["navDate"] and quote != current:
            raise UpstreamDataError("开放式基金排行同日存在冲突数据")

    if len(latest) < MIN_RANKING_QUOTE_ROWS:
        raise UpstreamDataError("开放式基金排行有效记录不足")
    return {"items": sorted(latest.values(), key=lambda item: item["fundCode"])}


def collect_market_tags() -> dict:
    """读取天天基金的行业和概念标签目录。"""
    body = _theme_request("GetBKListByBKTypeNew")
    data = body.get("Data")
    if not isinstance(data, dict):
        raise UpstreamDataError("行业概念目录格式无效")

    items = []
    categories = (("hy1", "industry"), ("hy2", "industry"), ("gn", "concept"))
    for key, category in categories:
        rows = data.get(key)
        if not isinstance(rows, list):
            raise UpstreamDataError("行业概念目录格式无效")
        for row in rows:
            if not isinstance(row, dict):
                raise UpstreamDataError("行业概念目录格式无效")
            tag_code = _text(row.get("INDEXCODE"))
            tag_name = _text(row.get("INDEXNAME"))
            if not tag_code or not TAG_CODE_PATTERN.fullmatch(tag_code) or not tag_name:
                raise UpstreamDataError("行业概念目录包含无效标签")
            items.append({"tagCode": tag_code, "tagName": tag_name, "category": category})

    unique = {}
    for item in items:
        previous = unique.get(item["tagCode"])
        if previous and previous != item:
            raise UpstreamDataError("行业概念目录存在冲突标签")
        unique[item["tagCode"]] = item
    if len(unique) < MIN_MARKET_TAGS:
        raise UpstreamDataError("行业概念目录有效记录不足")
    return {"items": sorted(unique.values(), key=lambda item: (item["category"], item["tagName"], item["tagCode"]))}


def collect_tag_funds(tag_code: str, page: int, page_size: int) -> dict:
    """按上游分页读取单个标签的基金代码及完整记录总数。"""
    body = _theme_request(
        "GetBKRelTopicFundNew",
        params={
            # 收益率相同或缺失会导致跨页重复，使用唯一基金代码稳定分页。
            "sort": "FCODE",
            "sorttype": "ASC",
            "pageindex": page,
            "pagesize": page_size,
            "tp": tag_code,
            "isbuy": "0",
        },
    )
    try:
        error_code = int(body.get("ErrCode", -1))
        total = int(body.get("TotalCount", -1))
    except (TypeError, ValueError) as error:
        raise UpstreamDataError("行业概念基金数据格式无效") from error
    rows = body.get("Data")
    # 商贸零售等暂无关联的标签返回 TotalCount=0、Data=null。
    if total == 0 and "Data" in body and rows is None:
        rows = []
    try:
        response_page = int(body.get("PageIndex", -1))
        response_page_size = int(body.get("PageSize", -1))
    except (TypeError, ValueError) as error:
        raise UpstreamDataError("行业概念基金分页信息无效") from error
    if (
        error_code != 0
        or total < 0
        or response_page != page
        or response_page_size != page_size
        or not isinstance(rows, list)
        or len(rows) > page_size
    ):
        raise UpstreamDataError("行业概念基金数据格式无效")

    expected_count = max(0, min(page_size, total - (page - 1) * page_size))
    if len(rows) != expected_count:
        raise UpstreamDataError("行业概念基金分页数据不完整")

    fund_codes = []
    for row in rows:
        if not isinstance(row, dict):
            raise UpstreamDataError("行业概念基金分页数据格式无效")
        fund_code = _valid_code(row.get("FCODE"))
        if not fund_code:
            raise UpstreamDataError("行业概念基金包含无效基金代码")
        fund_codes.append(fund_code)

    return {
        "tagCode": tag_code,
        "page": page,
        "pageSize": page_size,
        "total": total,
        "fundCodes": sorted(set(fund_codes)),
    }


def _latest_dated_quotes(frame, code_column: str, change_column: str) -> list[dict]:
    date_columns: dict[str, tuple[str | None, str | None]] = {}
    for column in frame.columns:
        if not isinstance(column, str):
            continue
        nav_match = DATE_NAV_PATTERN.fullmatch(column)
        cumulative_match = DATE_CUMULATIVE_PATTERN.fullmatch(column)
        if nav_match:
            nav_date = nav_match.group(1)
            date_columns.setdefault(nav_date, (None, None))
            date_columns[nav_date] = (column, date_columns[nav_date][1])
        elif cumulative_match:
            nav_date = cumulative_match.group(1)
            date_columns.setdefault(nav_date, (None, None))
            date_columns[nav_date] = (date_columns[nav_date][0], column)
    if code_column not in frame.columns or change_column not in frame.columns or not date_columns:
        raise UpstreamDataError("基金净值字段不完整")

    current_date = max(date_columns)
    latest: dict[str, dict] = {}
    for _, row in frame.iterrows():
        fund_code = _valid_code(row[code_column])
        if not fund_code:
            continue
        for nav_date in sorted(date_columns, reverse=True):
            nav_column, cumulative_column = date_columns[nav_date]
            nav = _positive_number(row[nav_column]) if nav_column else None
            if nav is None:
                continue
            cumulative_nav = _positive_number(row[cumulative_column]) if cumulative_column else None
            quote = {
                "fundCode": fund_code,
                "navDate": nav_date,
                "nav": nav,
                "cumulativeNav": cumulative_nav,
                "dailyChangePercent": _number(row[change_column]) if nav_date == current_date else None,
            }
            current = latest.get(fund_code)
            if current is None or nav_date > current["navDate"]:
                latest[fund_code] = quote
            elif nav_date == current["navDate"] and current != quote:
                raise UpstreamDataError("基金净值同日存在冲突数据")
            break

    if not latest:
        raise UpstreamDataError("基金净值没有有效记录")
    return sorted(latest.values(), key=lambda item: item["fundCode"])


def _theme_request(endpoint: str, params: dict | None = None) -> dict:
    response = requests.get(
        f"{THEME_API_BASE_URL}/{endpoint}",
        params=params,
        headers={"Referer": THEME_REFERER, "User-Agent": "Mozilla/5.0"},
        timeout=15,
    )
    response.raise_for_status()
    try:
        body = response.json()
    except ValueError as error:
        raise UpstreamDataError("行业概念接口返回格式无效") from error
    if not isinstance(body, dict):
        raise UpstreamDataError("行业概念接口返回格式无效")
    try:
        error_code = int(body.get("ErrCode", -1))
    except (TypeError, ValueError) as error:
        raise UpstreamDataError("行业概念接口状态无效") from error
    if error_code != 0:
        raise UpstreamDataError("行业概念接口返回业务错误")
    return body


def _valid_code(value: object) -> str | None:
    code = _text(value)
    return code if code and FUND_CODE_PATTERN.fullmatch(code) else None


def _date(value: object) -> str | None:
    try:
        parsed = date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None
    return parsed.isoformat()


def _text(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.lower() in {"nan", "none", "nat", "--"}:
        return None
    return text


def _number(value: object) -> float | None:
    text = _text(value)
    if text is None:
        return None
    try:
        number = float(text.removesuffix("%"))
    except ValueError:
        return None
    return number if isfinite(number) else None


def _positive_number(value: object) -> float | None:
    number = _number(value)
    return number if number is not None and number > 0 else None


def _unique_by_code(items: list[dict]) -> list[dict]:
    unique = {}
    for item in items:
        previous = unique.get(item["fundCode"])
        if previous and previous != item:
            raise UpstreamDataError("基金目录存在冲突代码")
        unique[item["fundCode"]] = item
    return sorted(unique.values(), key=lambda item: item["fundCode"])
