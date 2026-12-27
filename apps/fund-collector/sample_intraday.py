"""只读采样，标准输出逐行记录批次及各轮询周期的统计结果。"""

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import json
import time

import requests

from app import collect_intraday_batch, collect_trading_days


BEIJING = timezone(timedelta(hours=8))
CODES = ["001577", "011609", "001557", "000198"]


def session(at: datetime) -> str | None:
    day = at.date()
    if not collect_trading_days(day, day):
        return None
    clock = at.strftime("%H:%M")
    if "09:30" <= clock <= "11:30":
        return f"{day} AM"
    if "13:00" <= clock <= "15:00":
        return f"{day} PM"
    return None


def sample(count: int):
    start = time.monotonic()
    failures = 0
    resume = 0
    for slot in range(count):
        time.sleep(max(0, start + slot * 30 - time.monotonic()))
        batch = {"slot": slot, "started": datetime.now(BEIJING).isoformat()}
        if slot < resume:
            yield {**batch, "skipped": True}
            continue
        before = time.monotonic()
        try:
            batch["quotes"] = collect_intraday_batch(CODES)
            failures = 0
        except (requests.RequestException, ValueError) as error:
            batch["error"] = str(error)
            resume = slot + (2, 4, 10)[min(failures, 2)]
            failures += 1
        batch["received"] = datetime.now(BEIJING).isoformat()
        batch["elapsedMs"] = round((time.monotonic() - before) * 1000)
        yield batch


def summarize(batches: list[dict], stride: int) -> dict:
    stats = Counter()
    latest = {}
    ages = []
    elapsed = []
    for batch in batches[::stride]:
        if batch.get("skipped"):
            stats["skipped"] += 1
            continue
        elapsed.append(batch["elapsedMs"])
        if "error" in batch:
            stats["failed"] += 1
            continue
        received = datetime.fromisoformat(batch["received"])
        for code, quote in batch["quotes"].items():
            if not quote:
                stats["missing"] += 1
                continue
            source = datetime.fromisoformat(quote["estimatedAt"]).astimezone(BEIJING)
            if not session(received) or session(source) != session(received) or source > received:
                stats["outsideSession"] += 1
                continue
            values = (quote["nav"], quote["changePercent"])
            if code in latest:
                previous, old_values = latest[code]
                if source < previous:
                    stats["outOfOrder"] += 1
                    continue
                if source == previous:
                    stats["duplicate" if values == old_values else "revised"] += 1
                    latest[code] = (source, values)
                    continue
            latest[code] = (source, values)
            stats["fresh"] += 1
            ages.append((received - source).total_seconds())
    return {
        "intervalSeconds": stride * 30, "requests": len(elapsed), "counts": dict(stats),
        "failureRate": stats["failed"] / len(elapsed) if elapsed else None,
        "meanBatchMs": round(sum(elapsed) / len(elapsed)) if elapsed else None,
        "maxBatchMs": max(elapsed, default=None),
        "coverage": len(latest) / len(CODES),
        "meanQuoteAgeSeconds": round(sum(ages) / len(ages), 1) if ages else None,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--control", action="store_true", help="仅采三批，检查休市旧报价和缺数")
    args = parser.parse_args()
    now = datetime.now(BEIJING)
    if not args.control and (not session(now) or session(now) != session(now + timedelta(minutes=30))):
        parser.error("请在同一交易时段还剩至少 30 分钟时采样，休市对照使用 --control")
    records = []
    for record in sample(3 if args.control else 60):
        print(json.dumps(record, ensure_ascii=False), flush=True)
        records.append(record)
    for step in ([1] if args.control else [1, 2, 10]):
        print(json.dumps(summarize(records, step)))
    if not any("quotes" in record for record in records):
        raise SystemExit("没有成功采集的批次")
