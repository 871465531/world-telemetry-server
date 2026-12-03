# 上传到 GitHub

本项目包含完整的自动化脚本，用于创建独立 GitHub 仓库并推送代码。

## 前置要求

### 必需
- **Git**（2.0+）
- **GitHub 账号**并配置 SSH 或 HTTPS 认证

### 推荐（可选）
- **GitHub CLI** (`gh`) - 自动创建仓库和 Pull Request

## 快速开始

### 方法 1：使用 GitHub CLI（推荐）

1. 安装并认证 GitHub CLI：
   ```powershell
   # 下载安装：https://cli.github.com/
   gh auth login
   ```

2. 运行上传脚本：
   ```powershell
   cd "C:\Users\EDY\Documents\ChatGPT\ai live2d\world-telemetry-server"
   .\upload-to-github.ps1
   ```

3. 脚本会自动：
   - ✅ 检查敏感文件（如发现立即停止）
   - ✅ 创建 GitHub 仓库 `world-telemetry-server`（私有）
   - ✅ 初始化 Git 并创建提交
   - ✅ 推送新分支 `feature/telemetry-server`
   - ✅ 创建 Pull Request

### 方法 2：手动配置仓库 URL

1. 在 GitHub 网页创建新仓库：
   - 名称：`world-telemetry-server`
   - 可见性：Private（推荐）
   - **不要**初始化 README、.gitignore 或 LICENSE

2. 复制仓库 URL（HTTPS 或 SSH）

3. 编辑 `upload-to-github.ps1`，修改第 11 行：
   ```powershell
   $REPO_URL = "https://github.com/你的用户名/world-telemetry-server.git"
   ```

4. 运行脚本：
   ```powershell
   .\upload-to-github.ps1
   ```

## 安全检查

脚本会自动排除以下敏感文件（已在 `.gitignore` 中配置）：

- ❌ `wrangler.json` - 生产配置
- ❌ `wrangler.test.json` - 测试配置
- ❌ `DEPLOYMENT-COMPLETE.md` - 包含 ADMIN_TOKEN
- ❌ `PRODUCTION-DEPLOYMENT.md` - 包含资源标识
- ❌ `.env*`、`.dev.vars*` - 环境配置

**如果检测到敏感文件即将被提交，脚本会立即停止。**

## 将要提交的文件

✅ **包含**：
- 源代码（`src/`）
- 测试代码（`test/`）
- 数据库迁移（`migrations/`）
- 文档（`README.md`、`docs/`）
- 配置模板（`wrangler.test.example.json`、`.env.example`）
- 脚本（`scripts/`）
- 依赖定义（`package.json`）

❌ **排除**：
- 生产配置和凭据
- 测试环境配置
- 部署记录（包含真实资源标识）
- node_modules/、日志文件

## 环境变量配置

代码中硬编码的 Cloudflare 资源标识已替换为环境变量：

1. 复制 `.env.example` 为 `.env.local`：
   ```powershell
   Copy-Item .env.example .env.local
   ```

2. 编辑 `.env.local`，填入真实值：
   ```bash
   CLOUDFLARE_ACCOUNT_ID=your_account_id_here
   PRODUCTION_D1_UUID=your_d1_uuid_here
   ```

3. `.env.local` 已在 `.gitignore` 中，不会被提交

## 分支策略

脚本会创建新分支 `feature/telemetry-server` 并推送，**不会直接修改 main 分支**。

推送后：
1. 在 GitHub 审查代码差异
2. 确认无敏感信息泄露
3. 合并 Pull Request 到 main

## 故障排除

### Git 命令未找到
确保 Git 已安装并在 PATH 中：
```powershell
git --version
```

### GitHub 认证失败
配置 Git 凭据：
```powershell
# HTTPS
git config --global credential.helper wincred

# SSH（推荐）
ssh-keygen -t ed25519 -C "your_email@example.com"
# 添加公钥到 GitHub: https://github.com/settings/keys
```

### 检测到敏感文件
1. 检查 `.gitignore` 是否正确
2. 运行 `git status --ignored` 查看被忽略的文件
3. 如需要，手动移除暂存区：`git rm --cached <file>`

### 网络连接问题
- 检查防火墙设置
- 尝试使用 VPN 或代理
- 或在有外网的环境执行

## 后续步骤

上传成功后：

1. **配置 Cloudflare 自定义域名**  
   当前 Worker 设置了 `workers_dev: false`，需要在 Cloudflare 控制台配置域名或路由

2. **云端验收**  
   在有外网的环境执行验收测试（详见部署记录）

3. **客户端集成**  
   实现远程授权开关和统计发送逻辑

## 支持

如遇问题：
- 查看脚本输出的详细错误信息
- 检查 `.gitignore` 配置
- 确认 GitHub 认证状态：`gh auth status`
