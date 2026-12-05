# 交接说明 - World 埋点服务

## 📦 仓库信息

- **GitHub 仓库**：https://github.com/871465531/world-telemetry-server
- **当前状态**：生产 Worker 已部署并绑定自定义域名，端到端验证通过
- **提交 SHA**：340f38f
- **作者**：lql97331 <lql97331@gmail.com>
- **日期**：2026-12-05

## 🌐 生产接入端点（已验证可用）

- **上报接口**：`POST https://telemetry.871465531.xyz/v1/daily`
  - 请求头：`Content-Type: application/json`、`Idempotency-Key: <UUID v4>`
- **管理接口**：`GET https://telemetry.871465531.xyz/v1/admin/daily?day=YYYY-MM-DD`
  - 请求头：`Authorization: Bearer <ADMIN_TOKEN>`（Cloudflare Worker Secret）
- **Worker 版本**：`ddb43830-6ccb-413d-95d2-41f2d082a6a1`
- **域名 Zone**：`871465531.xyz`（Zone ID: 97492ae8cc028e17546bf18e6a9e5d46，active）

**⚠️ 旧文档中 `/v1/report` 和 `X-Idempotency-Key` 为错误写法，正确为 `/v1/daily` 和 `Idempotency-Key`。**

## ✅ 已完成的工作

### 1. 服务端部署（Cloudflare）
- ✅ Worker 已部署：`world-telemetry`
- ✅ 自定义域名已绑定：`telemetry.871465531.xyz`（2026-12-05 端到端验证通过）
- ✅ D1 数据库已初始化：`world-analytics`（6a6e7b69-d6d9-45bc-85d9-ba56b654af08）
- ✅ 数据表已创建：`daily_totals`、`daily_metrics`、`receipts`
- ✅ Cron 触发器已启用：每小时第 3 分钟清理过期数据
- ✅ Rate limiting 已配置：60 次/60 秒
- ✅ ADMIN_TOKEN 已设置（Cloudflare Secret）
- ✅ 端到端验证：上报 200 `{"accepted":true}`，管理接口返回 DAU=1、frequency=3

### 2. 代码质量
- ✅ 本地测试 8/8 通过（`npm test`）
- ✅ Codex 凭据审查通过（18 个文件，无敏感信息）
- ✅ 生产配置未提交到仓库（`.gitignore` 保护）

### 3. 文档完整性
- ✅ 技术文档齐全（见下方"关键文档"）
- ✅ 部署记录、交接信息、协议说明都已归档

## ⚠️ 待完成的工作

### 1. 客户端集成（待开发）
**当前状态**：客户端（World 桌面应用）还没有实现埋点发送功能。

**需要实现**：
1. 远程授权开关（用户同意后才发送）
2. 本地统计聚合（按 UTC 日汇总）
3. 生成幂等键（UUID v4）
4. 发送到 `POST https://telemetry.871465531.xyz/v1/daily`

**接入协议**：见 [`docs/协议与隐私.md`](docs/协议与隐私.md)（注意：路径为 `/v1/daily`，Header 为 `Idempotency-Key`）

### 2. 云端验收（已部分完成）
- ✅ 上报接口端到端验证通过
- ✅ 管理接口数据查询验证通过
- ⚠️ Cron 自动清理运行验证（需等下次触发确认）

## 📂 关键文档（仓库内）

| 文档 | 说明 |
|------|------|
| [`README.md`](https://github.com/871465531/world-telemetry-server/blob/main/README.md) | 项目说明、实现概述、本地运行 |
| [`CURRENT-STATUS.md`](https://github.com/871465531/world-telemetry-server/blob/main/CURRENT-STATUS.md) | **当前部署状态和域名配置说明** ⭐ |
| [`CUSTOM-DOMAIN-GUIDE.md`](https://github.com/871465531/world-telemetry-server/blob/main/CUSTOM-DOMAIN-GUIDE.md) | **自定义域名配置步骤** ⭐ |
| [`docs/World-变更交接.md`](https://github.com/871465531/world-telemetry-server/blob/main/docs/World-%E5%8F%98%E6%9B%B4%E4%BA%A4%E6%8E%A5.md) | 变更记录、源码哈希、回滚入口 |
| [`docs/部署与验收.md`](https://github.com/871465531/world-telemetry-server/blob/main/docs/%E9%83%A8%E7%BD%B2%E4%B8%8E%E9%AA%8C%E6%94%B6.md) | 测试环境部署流程、生产变更步骤 |
| [`docs/协议与隐私.md`](https://github.com/871465531/world-telemetry-server/blob/main/docs/%E5%8D%8F%E8%AE%AE%E4%B8%8E%E9%9A%90%E7%A7%81.md) | 客户端协议、数据保留、隐私政策 |

## 🚀 在新环境继续开发

### 克隆仓库
```bash
git clone https://github.com/871465531/world-telemetry-server.git
cd world-telemetry-server
```

### 安装依赖
```bash
npm install
```

### 运行测试
```bash
npm test
```

### 配置环境变量
```bash
# 复制环境变量模板
cp .env.example .env.local

# 编辑 .env.local，填入真实值：
# CLOUDFLARE_ACCOUNT_ID=你的账号ID
# PRODUCTION_D1_UUID=你的D1UUID
```

### 部署到 Cloudflare（需配置 Wrangler 认证）
```bash
# 登录 Cloudflare
npx wrangler login

# 查看当前部署
npx wrangler deployments list --name world-telemetry

# 重新部署（如需要）
npx wrangler deploy --config wrangler.json
```

## 🔐 敏感信息位置

**不在仓库中**（已通过 `.gitignore` 排除）：
- `wrangler.json` - 生产配置（包含真实 D1 UUID）
- `wrangler.test.json` - 测试配置
- `DEPLOYMENT-COMPLETE.md` - 包含 ADMIN_TOKEN
- `PRODUCTION-DEPLOYMENT.md` - 包含资源标识
- `.env.local` - 本地环境配置

**在 Cloudflare 控制台**：
- ADMIN_TOKEN：Workers & Pages → world-telemetry → Settings → Variables → Secrets
- D1 UUID：Cloudflare Dashboard → D1 → world-analytics

## 📊 资源标识（供参考）

**生产环境**：
- Cloudflare 账号：lql97331@gmail.com
- Worker 名称：`world-telemetry`
- D1 数据库：`world-analytics`
- Rate limit namespace：`26120202`

**测试环境**（文档中提到，可能未创建）：
- Worker 名称：`world-telemetry-test-20261202`
- D1 数据库：`world-analytics-test-20261202`

## 🔄 下一步操作建议

### 立即可做（不依赖网络）
1. ✅ 克隆仓库到新电脑
2. ✅ 运行本地测试验证代码
3. ✅ 阅读文档了解架构

### 需要外网环境
4. ⚠️ 配置自定义域名（见 `CUSTOM-DOMAIN-GUIDE.md`）
5. ⚠️ 执行云端验收测试（`scripts/smoke-test.js`）
6. ⚠️ 验证 Cron 自动清理运行

### 客户端开发
7. ⚠️ 在 World 应用中实现远程授权开关
8. ⚠️ 实现本地统计聚合和发送逻辑
9. ⚠️ 测试端到端数据流

## 💡 常见问题

### Q: 如何查询统计数据？
A: 配置域名后，使用管理接口：
```bash
curl "https://api.你的域名.com/v1/admin/daily?day=2026-12-03" \
  -H "Authorization: Bearer <ADMIN_TOKEN>"
```

### Q: 如何更换 ADMIN_TOKEN？
A: 在 Cloudflare Dashboard 重新设置 Secret：
```bash
npx wrangler secret put ADMIN_TOKEN --name world-telemetry
```

### Q: 如何回滚部署？
A: 参考 `docs/部署与验收.md` 的回滚步骤，或使用 Cloudflare Dashboard 的 Rollback 功能。

### Q: 客户端如何测试埋点？
A: 配置域名后，用 curl 模拟发送：
```bash
curl -X POST "https://api.你的域名.com/v1/report" \
  -H "Content-Type: application/json" \
  -H "X-Idempotency-Key: $(uuidgen)" \
  -d '{"schemaVersion":1,"host":"other","day":"2026-12-02","counts":{"world_active":1}}'
```

## 📞 联系方式

- GitHub Issues：https://github.com/871465531/world-telemetry-server/issues
- 原始开发记录：本地 `C:\Users\EDY\Documents\ChatGPT\ai live2d\world-telemetry-server`

## 📅 更新日志

- **2026-12-03**：初始提交，代码上传 GitHub，域名待配置
