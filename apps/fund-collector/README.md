# 基金净值采集器

通过 AKShare 查询最近一条确认单位净值。Fastify 调用采集接口，并负责将净值保存到 `fund_navs`。

## 本机开发

在 `apps/fund-collector/` 使用 Python 3.12 创建虚拟环境。Windows PowerShell 命令如下。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\waitress-serve.exe --listen=127.0.0.1:8000 app:app
```

采集器由开发者启动。`GET http://127.0.0.1:8000/v1/funds/001557/confirmed-nav` 返回 `quote`，其中 `fundCode` 为基金代码，`navDate` 为净值日期，`nav` 为单位净值。无可用净值时返回 `quote: null`，上游请求失败时返回 HTTP 502。

Fastify 的配置和手动同步命令见[开发说明](../../docs/monorepo.md#手动同步确认净值)。

## 容器部署

本机使用虚拟环境即可。需要以容器部署时，可在仓库根目录执行以下命令。

```powershell
docker build -t fundmanager-fund-collector apps/fund-collector
docker run --rm -p 127.0.0.1:8000:8000 fundmanager-fund-collector
```

Fastify 和采集器同在容器网络时，使用采集器的内部主机名配置 `FUND_NAV_COLLECTOR_URL`。采集接口用于本机或内部网络。
