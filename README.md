# World 每日使用统计接收服务

版本 0.1.0。一个 Cloudflare Worker 接收 VRM 桌宠工作室的匿名 UTC 日定稿，环境各自绑定一个 D1。**生产端点已验证可用（2026-12-05）**：`https://telemetry.871465531.xyz/v1/daily`。资源核对结果、源码哈希和回滚入口见 [World 变更交接](docs/World-变更交接.md)；交接说明见 [HANDOFF.md](HANDOFF.md)。

## 实现与本地运行

需要 Node.js 24+。在本目录运行 `npm.cmd test`，无需下载依赖。测试通过 Fetch 接口运行 Worker，以 Node 自带 SQLite 执行实际迁移和参数化 SQL。真实 workerd、D1 绑定和边缘限流需要独立云端验收。

| 入口 | 行为 |
| --- | --- |
| `POST /v1/daily` | 先按固定路由键限流，再限时、限字节读取，校验定稿并在一个 D1 写事务内更新回执与聚合。 |
| `GET /v1/admin/daily?day=YYYY-MM-DD` | 单独限流，校验管理员 Bearer 后查询一个完整 UTC 日，按 cortico / other 输出 DAU 及各指标的 installs、frequency。缺失值补零，无分页和任意 SQL。 |
| 每小时 UTC 第 3 分钟 | Cron 清理窗口外回执和汇总，通过外键级联清理功能计数。无需客户端流量触发。 |

运行代码见 [worker.js](src/worker.js)、[schema.js](src/schema.js)、[store.js](src/store.js)。独立首版迁移 [0001_daily_usage.sql](migrations/0001_daily_usage.sql) 建立三张表，主键均以日期开头。代码不在请求路径执行 DDL。

1. `receipts(day, key_hash)` 用日期和该份随机键的摘要去重。内容摘要包含原随机键、日期、版本、宿主和排序后的计数，字段顺序不影响 ACK。数据库不保存原键或逐份计数。
2. 首次提交领取事务内的 pending 标志，维护 `daily_totals(day, host)` 的份数上限和 DAU，维护 `daily_metrics(day, host, metric)` 的安装数和频次，再完成回执。并发重复和响应丢失后重试共享一次入账。任一写失败回滚整批操作。[D1 batch 事务语义](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)
3. 管理查询在同一批次读取两张聚合表。每个宿主当日 DAU 等于定稿内 `world_active=1` 的份数；每项正计数贡献一个使用安装和相应次数。`model_import` 的安装数在单份内对五个结果键取并集，总频次取 `model_import.attempt`。结果可能跨日，一份仅有结果的报告可贡献导入安装且贡献零次尝试。各结果键也分别输出。跨功能安装数不可相加推算独立安装数。

**读数代表已授权并成功上传的匿名安装趋势。** 重装、克隆、多个宿主、限流、漏传或伪造数据均会影响统计，无法据此识别真实人数、跨日留存或独立设备。

## 发布与验收材料

- [客户端协议与隐私保留](docs/协议与隐私.md)
- [测试环境验收、生产变更与回滚](docs/部署与验收.md)
- [World 变更交接与当前证据](docs/World-变更交接.md)
