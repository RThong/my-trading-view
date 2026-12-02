#!/usr/bin/env bash
# 生成 launchd 任务 com.mtv.pull 并重载:每小时(及登录 / 开机时)跑一次 scripts/pull-db.sh,把 GitHub 上最新的库拉下来。
# 库由私有仓库 market-snapshots 的 db.yml(GitHub Actions)写,本机只读、不再跑 job(方案见 docs/db-on-github.md);
# 原来的 com.mtv.daily / com.mtv.crypto / com.mtv.sec 已于 2026-12-02 停用。每台要看板的 Mac 跑一次本脚本。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LA="$HOME/Library/LaunchAgents"
LABEL=com.mtv.pull
mkdir -p "$ROOT/data/logs" "$LA"

# 先在前台把库拉到位再装任务:否则任务一装上就在后台下整份库,紧接着 bun run dev 拿不到锁、首屏读到空库
bash "$ROOT/scripts/pull-db.sh" || echo "警告:这次没拉成(见上;正有一次在拉时会拿不到锁),任务照装,之后每小时重试" >&2

cat > "$LA/$LABEL.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key><string>$LABEL</string>
    <!-- 由 scripts/gen-cron.sh 生成,勿手改。已是最新时 pull-db.sh 只查一次 Release 列表就退出。 -->
    <key>StartInterval</key><integer>3600</integer>
    <key>RunAtLoad</key><true/>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>$ROOT/scripts/wait-net.sh</string>
        <string>/bin/bash</string>
        <string>$ROOT/scripts/pull-db.sh</string>
    </array>
    <key>WorkingDirectory</key><string>$ROOT</string>
    <key>EnvironmentVariables</key>
    <dict>
        <!-- gh / bun 在 homebrew 下 -->
        <key>PATH</key><string>/opt/homebrew/bin:/usr/bin:/bin</string>
    </dict>
    <key>StandardOutPath</key><string>$ROOT/data/logs/pull-db.log</string>
    <key>StandardErrorPath</key><string>$ROOT/data/logs/pull-db.log</string>
</dict>
</plist>
EOF

plutil -lint "$LA/$LABEL.plist"
launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null || true
launchctl bootstrap "gui/$(id -u)" "$LA/$LABEL.plist"
echo "已生成并重载 $LABEL(每小时 + 登录时拉一次库,日志 data/logs/pull-db.log)"
