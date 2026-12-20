FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

# 版权文件随镜像分发（Apache-2.0 第 4 条）
COPY LICENSE NOTICE ./
COPY apps/fund-collector/requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY apps/fund-collector/fund_profile.py apps/fund-collector/fund_history.py ./
COPY apps/fund-collector/portfolio_industries.py ./
COPY apps/fund-collector/app.py apps/fund-collector/catalog.py apps/fund-collector/portfolio.py apps/fund-collector/sw-level2.csv ./

USER 10001
EXPOSE 8000
CMD ["waitress-serve", "--listen=0.0.0.0:8000", "--threads=2", "app:app"]
