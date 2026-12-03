# 方案:库放 GitHub、由 Actions 跑 daily

> 状态:**已切换**(2026-12-02)。库只由 `market-snapshots` 的 `db.yml`(GitHub Actions)写,存在它的 `db` Release;家里那台的 `com.mtv.daily` / `sec` / `crypto` 已停,每台 Mac 只跑 `com.mtv.pull`(`scripts/install-pull.sh` 生成,每小时 + 登录时跑 `scripts/pull-db.sh`),`bun run dev` 启动前也拉一次。剩下的只有下面 ⑥ 的清理。
> ⚠️ 本仓库(`RThong/open-regime`,原名 my-trading-view)是**公开仓库**:workflow 与 Release 都不能放这里(公开仓库的 Release 人人能下,库里有授权数据,Actions 日志也公开)。
> 放私有仓库(倾向直接用 `market-snapshots`:已有 cron-job.org 触发),checkout 公开的 open-regime 代码来跑。
> 起因:真实库只在家里那台电脑,公司电脑是空库;本机常关机 / 没网,快照型数据漏一天补不回。

## 想要的样子

- **只有 Actions 一处写库**:在私有仓库加定时 workflow(装 Bun → 跑 `daily` / `cryptoDaily` → 库压缩后传成 GitHub Release 附件,每次覆盖)。
- **本机只读**:看板启动时下载最新的库;家里、公司看到同一份,本机不再跑抓取 job(launchd 只剩拉库的 `com.mtv.pull`)。
- 库是累积的:每天传的是「旧数据 + 今天」的整份新库,覆盖上传不丢历史,跑一年就是一年的全部数据。
- 做成后 `RThong/market-snapshots` 里存原始文件那层(`fetch.sh` + `data` 分支、本机再写库)可以撤掉:Actions 本来就在收盘后跑;仓库本身留着放 workflow 和 Release。

## 已定的取舍

- **不用 git 提交存库**:SQLite 是二进制,每次提交存一整份,仓库越滚越大;单文件 > 100MB 被拒。
  Release 附件单个上限 2GB、覆盖不累积。Git LFS 免费额度 1GB 存储 / 月流量 1GB,每个版本都算,不用。
- **不能两台电脑都写库再上传**:后传的整份盖掉先传的。写库只在 Actions。
- **备份要不低于现在的 iCloud(`scripts/backup-db.sh`)才能停掉它**(2026-11-30 定)。它防的主要不是磁盘坏,是「库被悄悄写坏、几周后才发现」,两样都要搬过来:
  - **上传前校验**:`PRAGMA integrity_check` = ok,且各表行数**不比上一份少**(`market_series` 等累积表只增不减)。不过就不上传、job 记失败,线上仍是昨天那份好的 —— Actions 是唯一写库处,坏库一覆盖,所有电脑下到的都是坏的,这条比 iCloud 时更要紧。
    ⚠️ 实际门槛是**少于 1% 放行**;迁移里**有意删行**(换源、清旧序列)必须走 `storage/db.ts` 的 `pruneRows`,删除量登记进 `pruned` 表,校验时扣掉这一轮新跑的迁移登记的量(2026-12-03 起)。
    直接写 `DELETE` 超过 1% 会被拦,而且每轮都从旧库重来、迁移再删一遍,**库从此传不上去**(换 GPU 源时差点撞上:`job_run` 删 133 / 2503 行)。
    部署顺序:`check.ts` 认 `pruned` 这一版先上(向后兼容),带登记删除的迁移后推。
  - **两级轮转**:最近 14 天逐日 + 再往前 12 周每周一份(同 iCloud,窗口约 3 个月),存成带日期的 Release,超出的自动删。每份压缩约 5MB,26 份约 140MB,远低于限额。
  - iCloud 里已有的那批**别删**,留作搬库前最后的快照。长期要不要留第二处异地备份(如家里 Mac 每周把 Release 下一份到 iCloud,防 GitHub 账号 / 仓库出事),搬完再定。
- **体积估算**(未核实):大头是 `option_chain_raw`(每天十几条、每条几十 KB),一年约一两百 MB,加其它序列估计几百 MB 以内。

## 限制 / 要先解决的

1. **moomoo 期权只能在本机跑**(要连本机 OpenD,moomoo 把远程 IP 登录判为风险)→ ~~先切到 CBOE 主源~~ → 2026-11-30 已切(见 `docs/options-cboe-switch.md`),没有必须在本机跑的组了。
2. ~~**API key 放 GitHub Secrets**~~ → 2026-11-19 已配 `FRED_API_KEY` / `SEC_USER_AGENT` / `DART_API_KEY`(定时任务只用这三个;EIA / e-Stat 是读时现拉,不用放)。
3. ~~**云 IP 可能被部分源拦**~~ → **2026-11-19 实测全通**:在 Actions(美国弗吉尼亚、微软 IP)用空库真跑 `daily` / `cryptoDaily` / `aiChainFundamentals`,带上 Secrets(`FRED_API_KEY` / `SEC_USER_AGENT` / `DART_API_KEY`,已配在 `market-snapshots`),除 moomoo 外所有组都拉到了(SEC 季报 partial 是空库缺分部历史 + 一次 SEC 502,不是被拦)。三个任务共约 2.5 分钟。Binance 回 451,但它是读时现拉、跑在本机看板,不受影响;其它读时现拉的源(JPX / FINRA / 内閣府 / MOF 等)同理不用测。
4. **额度**:私有仓库免费每月 2000 分钟。2026-11-19 实测三个任务一轮约 2.5 分钟(按分钟向上取整约 3 分钟),一天两轮(主 + 补)约 6 分钟,每月约 200 分钟,够用。
5. **触发时刻**:GitHub 自带 `schedule` 在 `market-snapshots` 不触发或晚约 5 小时(已删),要靠 cron-job.org 调 `workflow_dispatch`(见其 README「触发」;现有 token 只授权这个仓库,workflow 放这里就直接在 cron-job.org 加任务)。原 launchd 是 JST 11/12/20/21/22 多点触发 + 「当天成功即止」守卫;Actions 这边至少排主 + 补两个点。
   快照型的组(期权链、ICE、MOVE)要在美东收盘后、VIX 夜盘前跑(见 `jobs/cboeArchive` 的 `archiveUsable`)。
6. **本机看板怎么拿库**:启动时下载、之后定时刷新?下载期间不能让正在读的连接读到半个文件(先下到临时文件再原子改名)。
7. **数据健康页 / 状态灯**读的是 `job_run`,库换成 Actions 写的那份后照常能看,但「最近一次运行」变成 Actions 的时刻。

## 搬完后可以停用的

都要等 Actions 稳定跑过几天、备份轮转确认生效之后再停:

- ~~`scripts/backup-db.sh` 与 `scripts/daily-run.sh`(iCloud 备份)~~ ✅ 2026-12-02 已删(本机任务一停备份就不跑了,留着无意义;旧备份文件仍在 iCloud)
- ~~家里的 launchd 定时任务(`com.mtv.daily` / `com.mtv.sec` / `com.mtv.crypto`)~~ ✅ 2026-12-02 已停(用户 12-01 授权不用再问)
- `market-snapshots` 的 `fetch.sh` + `data` 分支、本机 `jobs/cboeArchive` 等读存档的路径(见上「想要的样子」末条)

## 下一步

1. ~~量库大小~~ → 2026-11-19 量过,很小,Release 附件可行。
2. ~~家里能不能拉存档~~ → 2026-11-20 家里查存档成功。
3. ~~外部触发~~ → 2026-11-19 22:07 UTC 第一次外部触发成功,`2026-11-19T2207Z` 11 个文件齐全(23:17 那轮只补 ICE,同设计)。

三件都过了。时间线(2026-11-30 定):

4. ~~12-01 切 CBOE 主源~~ **11-30 已切** → **12-01 看一天**:6 个期权标的(QQQ / VIX / TLT / GLD / USO / IBIT)有 11-30 的行且来源是 CBOE;VIX 那行 `fetched_at` 落在 `archiveUsable` 窗口;状态灯 / 数据健康页没有新红灯;「期权」页 25Δ 连得上、没台阶。都正常才往下。
5. **最早 12-02 搬库**,约 1 天:
   1. 在 `market-snapshots` 加 workflow,先拿一个零依赖的组(如 `vx_term_structure`)跑通「下载库 → 跑组 → 上传」,再放开全部组;
   2. 加上传前校验 + 14 日 / 12 周轮转(见上「已定的取舍」);
   3. cron-job.org 加主 + 补两个触发点(美东收盘后、VIX 夜盘前);
   4. ~~停本机定时任务 → 本机最后备份一次 → 上传成初始库,此后只有 Actions 写库~~ ✅ 12-01 种子上传、12-02 停本机任务;
   5. ~~本机看板启动时下载最新的库(先下临时文件再原子改名,见限制 6)~~ ✅ 12-02(`scripts/pull-db.sh`)。
**2026-12-01 进度**:5.1 / 5.2 已做(`market-snapshots` 的 `db.yml` + `db/release.sh` + `db/check.ts`,Codex 与子代理两轮评审通过),
5.3 改成 `workflow_run` 接在 snapshot 之后 + cron-job.org 每天 UTC 03:00 / 11:00(JST 12 / 20 点)调 `db.yml` 的 `workflow_dispatch` 补晚发布的源(12-02 加,GitHub 自带定时只作备用);`scripts/pull-db.sh` 已写、未接。
用户已授权停本机定时任务不用再问,CSV 导出保留(pull 换库后接着跑 `export-csv.sh`)。**步骤(① ~ ⑤ 已做完,剩 ⑥ 与公司电脑装 `com.mtv.pull`):**

① ✅ `gh auth login`(没登过的电脑;要能读私有仓库 `RThong/market-snapshots`)。公司电脑 12-02 已加 RThong 账号(与工作账号并存,`gh auth switch -u <账号>` 切换;当前活动账号要是 RThong)。
② 看 Actions 第一次真抓的那轮(12-02 JST 07:10 前后,周三 daily 真跑;12-01 两轮都是「今天已成功」全跳过):
   `gh run list -R RThong/market-snapshots -w db`,再 `gh release download db -R RThong/market-snapshots -p '<最新逐日附件>'` 解开看 `job_run` 里当天各组是否 success。
   ✅ 12-02 核对:07:07 那轮 daily / crypto / sec 全组 success,12-01 的期权 7 个标的(CBOE 6 + Deribit)、ICE CDS / CDX、MOVE、WSJ、JGBi 都已入库;
   认沽认购比 / VX1 停在 11-30 是源还没发,有新鲜度探针、靠 03:00 / 11:00 UTC 两轮补(cron-job.org 两个任务 12-02 加,TEST RUN 204、触发的那轮 success);
   SPX skew / 软银 CDS 没探针、当天已成功就不重跑,次日 07:07 那轮才补(同 launchd 时代,晚一天是常态)。
③ ✅ 2026-12-02 已停(当时 daily / crypto 两个进程卡了 7 小时,一并结束;家里库最后一份留在 `data/mtv-home-final-2026-12-02.db`(gitignored),iCloud 里的旧备份不动):`launchctl bootout gui/$(id -u)/com.mtv.{daily,sec,crypto}` 并删了 `~/Library/LaunchAgents/` 下对应 plist。
④ ✅ 2026-12-02 家里那台已装,**公司电脑要每小时自动拉库就跑一次 `bash scripts/install-pull.sh`**(不跑也行,`bun run dev` 启动时会拉)。`scripts/install-pull.sh`(原名 `gen-cron.sh`)只生成 `com.mtv.pull`(`StartInterval` 3600 + `RunAtLoad`,直接跑 `pull-db.sh`,没网失败下个小时再试;PATH 含 homebrew 的 `gh`),装之前先在前台拉一次库(免得紧接着 `bun run dev` 读到空库);
   `package.json` 的 `dev` 先跑 `scripts/pull-db.sh`(失败也照常起服务)。
⑤ ✅ 2026-12-02:换库、已是最新跳过、并发第二个拿不到锁退出 75 都实测过;README / 用户手册 / AGENTS.md 里「本机 launchd 跑 job」的说法已改。
⑥ 2026-12-02 已删 `daily-run.sh` / `backup-db.sh`,以及只为本机定时任务存在的 `wait-net.sh`、`cron.sh`(看状态改用顶栏状态灯 + 数据健康页 + Actions 页);`gen-cron.sh` 改名 `install-pull.sh`。剩 `fetch.sh` 存档层,Actions 稳定几天后再议(见「搬完后可以停用的」)。

6. 搬完后,报警扫描(ROADMAP L4-1)直接写进这个 workflow,Mac 关机也照样推 Telegram(凭证加进 Secrets,见 AGENTS.md「秘密」那条)。
