# World 变更交接

## 2026-12-03 · VRM 桌宠工作室（World ID `vrm`）

每日使用统计接收服务 `world-telemetry-server@0.1.0` 为本地候选。[服务源码](../src/worker.js) · [迁移](../migrations/0001_daily_usage.sql) · [测试部署与本轮执行记录](部署与验收.md) · [客户端启用条件与协议](协议与隐私.md)

测试目标为 Worker `world-telemetry-test-20261202` 和 D1 `world-analytics-test-20261202`。本地复测 8/8 通过。终端访问 npm registry 和 Cloudflare API 受限，当前配额、测试绑定、活动部署及云端验收均待核实。本轮无云端写入，无需回滚服务或数据库。生产部署须在测试通过并经用户确认后执行。

本轮仅更新验收文档并新建本项目交接入口。[部署与验收.md](部署与验收.md) 更新前 SHA-256 为 `D44F8EDC08B4B7139F5097D673C7FEC98F374D614BF35F92AEA8206AD2A78342`，更新后为 `FA1191C9CBA0F46BC6CB33E70A0E873887A0D6BD7EFA95E6BA1C781CDB2648D3`。

### 2026-12-03 10:22（北京时间）测试部署重试

VRM 桌宠工作室（`vrm`）服务端 0.1.0 仍为本地候选，源码位于本项目 `src/`。本地复测 8/8。当前终端仍无法获取 Wrangler 或连接 Cloudflare API，控制台访问也未成功。此次未创建或修改云端资源，未生成可部署配置，真实场景验收待执行。测试目标、执行证据、续跑位置及生产草案见[部署与验收](部署与验收.md)。本次无服务或数据库回滚操作。

本次仅向两份文档追加执行记录，删除对应追加段即可还原。部署与验收文档 SHA-256 从 `FA1191C9CBA0F46BC6CB33E70A0E873887A0D6BD7EFA95E6BA1C781CDB2648D3` 变为 `25B12CEEBD3CC42DDC4F1CF43C586C9935E9D8EAD9BAAD71418B57C092AFFED4`。本交接文档追加前 SHA-256 为 `35AA7E44998C5D3667126C604A7AF513D3F3C82BF4BAB04399EF2F1C19F5CC91`。
