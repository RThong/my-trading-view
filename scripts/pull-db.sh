#!/usr/bin/env bash
# 本机的库从 GitHub 下:库由私有仓库 market-snapshots 的 db.yml(GitHub Actions)写,存在它的 `db` Release 里,
# 本机只读、不再跑 job(方案见 docs/db-on-github.md)。要先 `gh auth login`(账号要能读那个私有仓库)。
# 已是最新就什么也不做;launchd(com.mtv.pull)每小时跑一次,`bun run dev` 启动时也跑一次。
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p data # 新克隆的仓库没有 data/,下面的锁和临时文件都放这里
# 同一时刻只跑一个(launchd 与 dev 启动可能撞上):拿不到锁就直接退出。lockf 是内核锁,进程被杀也会自动释放
if [[ -z ${PULL_DB_LOCKED:-} ]]; then
  PULL_DB_LOCKED=1 exec lockf -t 0 data/.pull-db.lock "$PWD/scripts/pull-db.sh" "$@"
fi
REPO=RThong/market-snapshots
DB=data/mtv.db
VERSION=data/.db-version # 记下当前这份是哪个附件,没变就不重下

latest=$(gh release view db -R "$REPO" --json assets \
  --jq '[.assets[].name | select(test("^mtv-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}\\.db\\.gz$"))] | sort | last // empty')
[[ -n $latest ]] || { echo "Release 里没有库" >&2; exit 1; }
if [[ -f $DB && "$(cat "$VERSION" 2> /dev/null)" == "$latest" ]]; then
  echo "已是最新($latest)"
  exit 0
fi

# 下到同目录的临时文件,验完再 rename 盖上去:rename 是原子的,看板正在读的连接仍读旧文件,新请求读新文件
tmp=$(mktemp "$DB.download.XXXXXX")
trap 'rm -f "$tmp" "$tmp.gz"' EXIT
gh release download db -R "$REPO" -p "$latest" -O "$tmp.gz" --clobber
gzip -t "$tmp.gz"
gzip -dc "$tmp.gz" > "$tmp"
# 先判非空:sqlite3 打开不存在 / 空的文件会当成新空库,integrity_check 照样 ok
[[ -s $tmp && "$(sqlite3 "$tmp" 'PRAGMA integrity_check;' | head -1)" == ok ]] || { echo "下到的库校验不过,不替换" >&2; exit 1; }

# 库是 WAL 模式:-wal 里有没 checkpoint 的东西时换掉主文件,旧 -wal 会被套到新库上、把新库写坏。
# 看板每个请求开完即关,正常空闲时 -wal 不在或为 0 字节;不空就说明有连接正开着,这次先不换,下一轮再说
if [[ -s $DB-wal ]]; then
  echo "$DB-wal 不为空(有连接正开着),这次先不换" >&2
  exit 1
fi
mv -f "$tmp" "$DB"
echo "$latest" > "$VERSION"
echo "已更新到 $latest"

# 换了库就顺手刷新 reports/ 下的 CSV(原来由本机 daily 跑完导出,供外部分析读固定路径)。只告警不失败:库已换好
scripts/export-csv.sh || echo "警告:CSV 导出失败(库已更新),见上。" >&2
