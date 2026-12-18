import re
from datetime import datetime

import requests
from bs4 import BeautifulSoup

from catalog import UpstreamDataError


def _page(url):
    response = requests.get(url, timeout=10, headers={"User-Agent": "Mozilla/5.0"})
    response.raise_for_status()
    return BeautifulSoup(response.content, "lxml", from_encoding="utf-8")


def _date(value):
    match = re.search(r"\d{4}年\d{1,2}月\d{1,2}日", value)
    if not match:
        return None
    try:
        return datetime.strptime(match.group(), "%Y年%m月%d日").date().isoformat()
    except ValueError:
        return None


def collect_profile(code):
    """按字段名读取基金档案，金额和报告日配对返回。"""
    page = _page(f"https://fundf10.eastmoney.com/jbgk_{code}.html")
    fields = {}
    for label in page.select("th"):
        cell = label.find_next_sibling("td")
        if cell:
            value = cell.get_text(" ", strip=True)
            if value not in ("", "-", "--", "暂无数据"):
                fields[label.get_text(strip=True)] = value
    if not re.match(rf"^{code}(?!\d)", fields.get("基金代码", "")) or not fields.get("基金全称"):
        raise UpstreamDataError("基金档案的代码或全称无效")

    size = fields.get("净资产规模", "")
    amount = re.search(r"([\d.]+)亿元", size.replace(",", ""))
    report_date = _date(size)
    managers = [name.strip() for name in re.split(r"[、,，]", fields.get("基金经理人", "")) if name.strip()]
    return {
        "fundCode": code,
        "fullName": fields["基金全称"],
        "company": fields.get("基金管理人"),
        "managers": managers or None,
        "establishedOn": _date(fields.get("成立日期/规模", "")),
        "netAssetsYi": float(amount.group(1)) if amount and report_date else None,
        "reportDate": report_date if amount else None,
        "benchmark": fields.get("业绩比较基准"),
    }


def collect_profile_status(code):
    """只提取基金类型旁的风险标签和平台交易状态。"""
    page = _page(f"https://fund.eastmoney.com/{code}.html")
    if not page.title or f"({code})" not in page.title.get_text():
        raise UpstreamDataError("基金详情代码不匹配")
    risk = None
    for cell in page.select("td"):
        text = cell.get_text(strip=True)
        if text.startswith("类型："):
            match = re.search(r"\|\s*(中高|中低|高|中|低)风险", text)
            risk = match.group(1) + "风险" if match else None
            break
    label = page.find("span", string=re.compile(r"^\s*交易状态："))
    states = [item.get_text(strip=True) for item in label.parent.select(".staticCell")] if label else []
    if not any(states) and risk is None:
        raise UpstreamDataError("未取得风险标签或交易状态")
    return {"fundCode": code, "riskLabel": risk, "tradingStatus": [s for s in states if s] or None}
