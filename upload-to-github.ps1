# World Telemetry Server - GitHub 上传脚本
# 使用前请确保已安装 Git 和配置 GitHub 认证

# ============================================
# 配置区域 - 请根据实际情况修改
# ============================================

# GitHub 仓库 URL（请替换为你的实际仓库）
# 推荐：创建新独立仓库
$REPO_URL = "https://github.com/你的用户名/world-telemetry-server.git"

# 如果已安装 GitHub CLI，可以自动创建仓库（脚本会检测）
$AUTO_CREATE_REPO = $true
$REPO_NAME = "world-telemetry-server"
$REPO_DESCRIPTION = "Cloudflare Workers telemetry server for World application"
$REPO_PRIVATE = $true

# 分支名称
$BRANCH_NAME = "feature/telemetry-server"

# ============================================
# 执行区域 - 通常不需要修改
# ============================================

$ErrorActionPreference = "Stop"
$PROJECT_DIR = "C:\Users\EDY\Documents\ChatGPT\ai live2d\world-telemetry-server"

Write-Host "=====================================" -ForegroundColor Cyan
Write-Host "World Telemetry Server GitHub 上传" -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan
Write-Host ""

# 1. 检查项目目录
if (-not (Test-Path $PROJECT_DIR)) {
    Write-Error "项目目录不存在: $PROJECT_DIR"
    exit 1
}

Set-Location $PROJECT_DIR
Write-Host "✓ 切换到项目目录: $PROJECT_DIR" -ForegroundColor Green

# 2. 检查 Git 是否可用
try {
    $gitVersion = git --version
    Write-Host "✓ Git 版本: $gitVersion" -ForegroundColor Green
} catch {
    Write-Error "Git 未安装或不在 PATH 中。请先安装 Git: https://git-scm.com/download/win"
    exit 1
}

# 3. 验证 .gitignore 是否正确
Write-Host ""
Write-Host "检查 .gitignore 配置..." -ForegroundColor Yellow
$gitignoreContent = Get-Content .gitignore -Raw
$requiredIgnores = @('wrangler.json', 'wrangler.test.json', 'DEPLOYMENT-COMPLETE.md', '.env', 'node_modules/')
$missingIgnores = @()

foreach ($pattern in $requiredIgnores) {
    if ($gitignoreContent -notmatch [regex]::Escape($pattern)) {
        $missingIgnores += $pattern
    }
}

if ($missingIgnores.Count -gt 0) {
    Write-Warning "以下敏感文件模式未在 .gitignore 中:"
    $missingIgnores | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
    $continue = Read-Host "是否继续? (y/N)"
    if ($continue -ne 'y') {
        exit 0
    }
}

Write-Host "✓ .gitignore 配置检查完成" -ForegroundColor Green

# 4. 初始化 Git 仓库（如果尚未初始化）
if (-not (Test-Path .git)) {
    Write-Host ""
    Write-Host "初始化 Git 仓库..." -ForegroundColor Yellow
    git init
    Write-Host "✓ Git 仓库已初始化" -ForegroundColor Green
} else {
    Write-Host "✓ Git 仓库已存在" -ForegroundColor Green
}

# 5. 显示将要提交的文件（排除 ignored 文件）
Write-Host ""
Write-Host "=====================================" -ForegroundColor Cyan
Write-Host "将要提交的文件清单（请仔细审查）:" -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan
git add -A --dry-run
Write-Host ""

# 6. 检查敏感文件
Write-Host "检查敏感文件..." -ForegroundColor Yellow
$sensitivePaths = @(
    'wrangler.json',
    'wrangler.test.json', 
    'DEPLOYMENT-COMPLETE.md',
    'PRODUCTION-DEPLOYMENT.md',
    '.env',
    '.env.local',
    '.dev.vars'
)

$foundSensitive = @()
foreach ($path in $sensitivePaths) {
    if (Test-Path $path) {
        $status = git status --porcelain $path 2>$null
        if ($status -and $status -notmatch '^\?\?') {
            $foundSensitive += $path
        }
    }
}

if ($foundSensitive.Count -gt 0) {
    Write-Error "发现以下敏感文件即将被提交:"
    $foundSensitive | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    Write-Host "请检查 .gitignore 配置后重试。" -ForegroundColor Red
    exit 1
}

Write-Host "✓ 未发现敏感文件" -ForegroundColor Green

# 7. 确认继续
Write-Host ""
$confirm = Read-Host "确认添加并提交这些文件? (y/N)"
if ($confirm -ne 'y') {
    Write-Host "操作已取消。" -ForegroundColor Yellow
    exit 0
}

# 8. 添加文件
Write-Host ""
Write-Host "添加文件到暂存区..." -ForegroundColor Yellow
git add -A
Write-Host "✓ 文件已添加" -ForegroundColor Green

# 9. 创建提交
Write-Host ""
Write-Host "创建提交..." -ForegroundColor Yellow
$commitMessage = @"
feat: World telemetry server initial implementation

- Cloudflare Workers + D1 埋点接收服务
- 幂等回执机制（同键同内容可重试）
- UTC 日聚合统计（DAU、功能计数）
- 管理接口查询（带 token 鉴权）
- Rate limiting（60次/分钟）
- 自动清理过期数据（Cron）
- 完整本地测试（8/8 通过）

实现功能:
- POST /v1/report - 接收每日统计
- GET /v1/admin/daily?day=YYYY-MM-DD - 查询聚合数据
- Cron 3 * * * * - 清理 90 天外聚合和 2 天外回执

技术栈:
- Cloudflare Workers (nodejs_compat)
- D1 SQLite (remote)
- Node.js test runner (本地测试)

部署说明见 PRODUCTION-DEPLOYMENT.md（不包含在提交中）
"@

git commit -m $commitMessage
Write-Host "✓ 提交已创建" -ForegroundColor Green

# 10. 配置远端（如果尚未配置）
Write-Host ""
Write-Host "配置 GitHub 远端..." -ForegroundColor Yellow
$existingRemote = git remote get-url origin 2>$null

if ($existingRemote) {
    Write-Host "已存在远端: $existingRemote" -ForegroundColor Yellow
    $changeRemote = Read-Host "是否更改为 $REPO_URL? (y/N)"
    if ($changeRemote -eq 'y') {
        git remote set-url origin $REPO_URL
        Write-Host "✓ 远端已更新" -ForegroundColor Green
    }
} else {
    # 检查是否可以自动创建仓库
    if ($AUTO_CREATE_REPO) {
        $ghAvailable = Get-Command gh -ErrorAction SilentlyContinue
        if ($ghAvailable) {
            Write-Host "检测到 GitHub CLI，尝试自动创建仓库..." -ForegroundColor Yellow
            $ghAuth = gh auth status 2>&1
            if ($LASTEXITCODE -eq 0) {
                Write-Host "GitHub CLI 已认证" -ForegroundColor Green
                $createConfirm = Read-Host "是否创建新的 GitHub 仓库 '$REPO_NAME'? (y/N)"
                if ($createConfirm -eq 'y') {
                    $visibilityFlag = if ($REPO_PRIVATE) { "--private" } else { "--public" }
                    gh repo create $REPO_NAME $visibilityFlag --description $REPO_DESCRIPTION --source . --remote origin
                    if ($LASTEXITCODE -eq 0) {
                        Write-Host "✓ GitHub 仓库已创建" -ForegroundColor Green
                        $REPO_URL = (git remote get-url origin)
                    } else {
                        Write-Warning "仓库创建失败，请手动创建并配置 remote"
                        exit 1
                    }
                }
            } else {
                Write-Warning "GitHub CLI 未认证，请先运行: gh auth login"
            }
        }
    }
    
    # 如果仍未配置 remote，要求手动输入
    if (-not (git remote get-url origin 2>$null)) {
        if ($REPO_URL -match '你的用户名') {
            Write-Error "请先在脚本顶部配置正确的 REPO_URL，或安装并认证 GitHub CLI"
            exit 1
        }
        git remote add origin $REPO_URL
        Write-Host "✓ 远端已添加: $REPO_URL" -ForegroundColor Green
    }
}

# 11. 创建并切换到新分支
Write-Host ""
Write-Host "创建新分支: $BRANCH_NAME" -ForegroundColor Yellow
$currentBranch = git branch --show-current 2>$null

if ($currentBranch -eq $BRANCH_NAME) {
    Write-Host "已在分支 $BRANCH_NAME 上" -ForegroundColor Green
} else {
    git checkout -b $BRANCH_NAME 2>$null
    if ($LASTEXITCODE -ne 0) {
        git checkout $BRANCH_NAME
    }
    Write-Host "✓ 已切换到分支: $BRANCH_NAME" -ForegroundColor Green
}

# 12. 推送到 GitHub
Write-Host ""
Write-Host "=====================================" -ForegroundColor Cyan
Write-Host "准备推送到 GitHub" -ForegroundColor Cyan
Write-Host "=====================================" -ForegroundColor Cyan
Write-Host "远端: $REPO_URL" -ForegroundColor Cyan
Write-Host "分支: $BRANCH_NAME" -ForegroundColor Cyan
Write-Host ""
$pushConfirm = Read-Host "确认推送? (y/N)"

if ($pushConfirm -ne 'y') {
    Write-Host "操作已取消。本地提交已保留。" -ForegroundColor Yellow
    exit 0
}

Write-Host ""
Write-Host "推送到 GitHub..." -ForegroundColor Yellow
git push -u origin $BRANCH_NAME

if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ 推送成功!" -ForegroundColor Green
} else {
    Write-Error "推送失败。请检查 GitHub 认证和仓库权限。"
    exit 1
}

# 13. 创建 Pull Request（如果安装了 GitHub CLI）
Write-Host ""
$ghAvailable = Get-Command gh -ErrorAction SilentlyContinue

if ($ghAvailable) {
    Write-Host "检测到 GitHub CLI，是否创建 Pull Request? (y/N)" -ForegroundColor Yellow
    $createPR = Read-Host
    
    if ($createPR -eq 'y') {
        $prTitle = "feat: Add World telemetry server"
        $prBody = @"
## 功能说明
添加 Cloudflare Workers + D1 埋点接收服务，用于收集 World 应用匿名使用统计。

## 主要特性
- ✅ 幂等回执机制（同键同内容可重试）
- ✅ UTC 日聚合统计（DAU、功能计数）
- ✅ 管理接口查询（带 token 鉴权）
- ✅ Rate limiting（60次/分钟）
- ✅ 自动清理过期数据（Cron）
- ✅ 完整本地测试（8/8 通过）

## 部署状态
- ✅ 生产 D1 migration 已执行
- ✅ 生产 Worker 已部署
- ✅ Cron 触发器已启用
- ⚠️ 需要配置自定义域名（当前 workers_dev: false）

## 安全检查
- ✅ .gitignore 已配置排除敏感文件
- ✅ 生产配置文件未提交
- ✅ ADMIN_TOKEN 未提交
- ✅ 测试配置文件未提交

## 后续步骤
1. 在 Cloudflare 控制台配置自定义域名
2. 在有外网环境执行云端验收
3. 客户端实现远程授权和发送逻辑

详见 PRODUCTION-DEPLOYMENT.md（部署环境专有，未提交）
"@
        
        gh pr create --title $prTitle --body $prBody --base main
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host "✓ Pull Request 已创建!" -ForegroundColor Green
        } else {
            Write-Warning "PR 创建失败，请手动在 GitHub 创建。"
        }
    }
} else {
    Write-Host ""
    Write-Host "=====================================" -ForegroundColor Green
    Write-Host "上传完成!" -ForegroundColor Green
    Write-Host "=====================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "下一步：在 GitHub 网页创建 Pull Request" -ForegroundColor Yellow
    Write-Host "从分支: $BRANCH_NAME" -ForegroundColor Cyan
    Write-Host "到分支: main (或 master)" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "仓库地址: $REPO_URL" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "本地 Git 状态:" -ForegroundColor Yellow
git status --short
git log --oneline -n 3
