import { fetchWithTimeout } from './http';
import type { Point } from '../analytics/regime';
import { HISTORY_START_DATE } from '../config';
import {
  UST_COL_TO_TENOR as COL_TO_TENOR,
  UST_REAL_COL_TO_TENOR as REAL_COL_TO_TENOR,
} from '../../shared/rateCurveDefs';

// 美国财政部每日曲线直发源(当天收盘即出,比 FRED 快 1-2 天)。无需 key。
// FRED 的 DGS(名义)/ DFII(TIPS 实际)本就是搬这两张表(经 H.15),数值一致,只是固定晚一个工作日。
// 2026-12 官网改版:旧的 `daily-treasury-rates.csv/{year}/all?type=...` 整站 404,改成静态存档
// (清单在 /api/rates/manifest.json):2024 起每年一份(今年那份当天更新),2023 及以前只有合并文件。
const ARCHIVE =
  'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rate-archives';
const LAST_BUNDLED_YEAR = 2023;
function csvUrl(base: string, file: string) {
  return `${ARCHIVE}/${base}-${file}.csv`;
}

// 列名 → 期限的对照表搬到 shared(图表编辑器按它列期限),这里照旧按原名使用 / 转出
export { UST_REAL_TENORS, UST_TENORS } from '../../shared/rateCurveDefs';

// 解析一年 CSV → {tenor: Point[]}。列按表头名定位(各年列集不同,不能靠下标)。
// 日期 MM/DD/YYYY → YYYY-MM-DD;空格子 / 非数跳过(假日某档可能缺)。
// 表头不分大小写:按年文件是「5 Yr」/「5 YR」,2023 及以前的合并文件全小写「5 yr」。
export function parseTreasuryPar(csv: string, colToTenor = COL_TO_TENOR): Record<string, Point[]> {
  const lines = csv.trim().split(/\r?\n/);
  const lookup = new Map(Object.entries(colToTenor).map(([name, tenor]) => [name.toLowerCase(), tenor]));
  const header = lines[0].split(',').map((h) => h.replace(/"/g, '').trim().toLowerCase());
  const cols = header.flatMap((name, i) => {
    const tenor = lookup.get(name);
    return tenor ? [{ i, tenor }] : [];
  });

  const rows = lines.slice(1).flatMap((line) => {
    const c = line.split(',');
    const [m, d, y] = c[0].split('/');
    return y ? [{ c, date: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` }] : [];
  });

  const points = rows.flatMap(({ c, date }) =>
    cols.flatMap(({ i, tenor }) => {
      const raw = c[i]?.trim();
      const v = Number(raw);
      return raw && Number.isFinite(v) ? [{ tenor, date, value: v }] : [];
    }),
  );

  // 按期限分组:两列映射到同一期限时合并,不是后一列盖掉前一列。
  // 一个点都没有的期限不出键(调用方靠「键数为 0」判整张表没解析出来)
  return Object.fromEntries(
    [...Map.groupBy(points, (p) => p.tenor)].map(([tenor, ps]) => [
      tenor,
      ps.map(({ date, value }) => ({ date, value })),
    ]),
  );
}

/** 两张表各自有数的第一年:名义 par 曲线 1990 起,TIPS 实际曲线 2003 起(= 合并存档文件名的起始年)。 */
export const UST_FIRST_YEAR = 1990;
export const UST_REAL_FIRST_YEAR = 2003;
const DEFAULT_START_YEAR = Number(HISTORY_START_DATE.slice(0, 4));

// 往年文件进程内缓存(同 Westmetall):往年数据不再变,每次刷新只现拉今年那一份。2026-11 起 regime 多拉了 TIPS 曲线,
// 请求翻倍,加上失败后 10 分钟一重试,撞上了财政部 Akamai 的频率限制(间歇 403 Access Denied)。
// 按 doFetch 分开存:测试各自传桩函数,互不串缓存。
const fileCache = new WeakMap<typeof fetchWithTimeout, Map<string, Record<string, Point[]>>>();

// 拉 startYear(默认 HISTORY_START_DATE 那年)→ 今年:2023 及以前取合并文件、截掉 startYear 之前的,2024 起逐年。
// **任一文件失败即整体抛**,不跳过:跳过的话缺一段(或缺今年 = 曲线停在去年底)的结果看上去仍然「齐全」,
// 会被路由缓存当完整结果存 6h 并写盘。整体抛则由调用方降级 —— yield-curve / regime 都会拿上一份成功值顶上。
async function fetchCurve(
  base: string,
  firstYear: number,
  colToTenor: Record<string, string>,
  label: string,
  doFetch: typeof fetchWithTimeout,
  now: Date,
  startYear: number,
): Promise<Record<string, Point[]>> {
  const endYear = now.getUTCFullYear();
  // 1 月上旬今年可能还没有交易日(文件还不存在);取 10 号留出元旦假期余量
  const isEarlyJan = now.getUTCMonth() === 0 && now.getUTCDate() <= 10;
  const firstYearly = Math.max(startYear, LAST_BUNDLED_YEAR + 1);
  const files = [
    ...(startYear <= LAST_BUNDLED_YEAR ? [{ file: `${firstYear}-${LAST_BUNDLED_YEAR}`, year: LAST_BUNDLED_YEAR }] : []),
    ...Array.from({ length: endYear - firstYearly + 1 }, (_, i) => ({
      file: String(firstYearly + i),
      year: firstYearly + i,
    })),
  ];
  const cache = fileCache.get(doFetch) ?? new Map<string, Record<string, Point[]>>();
  fileCache.set(doFetch, cache);
  // 1 月上半月去年的文件可能还在补最后几天,不缓存
  const isFinal = (y: number) =>
    y < endYear - 1 || (y === endYear - 1 && !(now.getUTCMonth() === 0 && now.getUTCDate() <= 15));

  const fetchFileRaw = async ({ file, year }: { file: string; year: number }) => {
    const res = await doFetch(csvUrl(base, file), { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const tolerateEmpty = year === endYear && isEarlyJan;
    if (res.status === 404 && tolerateEmpty) return {};
    if (!res.ok) throw new Error(`${label} ${file}: ${res.status}`);

    // 空 body / HTML 错误页(一档都解析不出)一律当失败(只在 1 月上旬放过今年)—— 只看 HTTP 200 会让缺段结果冒充完整被缓存。
    // 单档缺(如某档表头改名)不在这里抛,交给调用方把那一档归 unavailable,别让一档拖垮整条曲线。
    const csv = await res.text();
    if (!csv.trim() && tolerateEmpty) return {};
    const parsed = parseTreasuryPar(csv, colToTenor);
    if (!Object.keys(parsed).length) throw new Error(`${label} ${file}: 无数据`);
    return parsed;
  };
  const fetchFile = async (f: { file: string; year: number }) => {
    const hit = cache.get(`${base}|${f.file}`);
    if (hit) return hit;
    const parsed = await fetchFileRaw(f);
    if (isFinal(f.year)) cache.set(`${base}|${f.file}`, parsed);
    return parsed;
  };
  const perFile = await Promise.all(files.map(fetchFile));

  const from = `${startYear}-01-01`;
  const tenors = [...new Set(perFile.flatMap((parsed) => Object.keys(parsed)))];
  return Object.fromEntries(
    tenors.map((tenor) => [
      tenor,
      perFile
        .flatMap((parsed) => parsed[tenor] ?? [])
        .filter((p) => p.date >= from)
        .sort((a, b) => a.date.localeCompare(b.date)),
    ]),
  );
}

/**
 * 名义 par yield 曲线(11 档)。startYear 缺省 = 全站起点(2018);图表编辑器要长历史时传 UST_FIRST_YEAR。
 * 早年有的档位还没发行(1M 2001 起、20Y 1993 前与 30Y 2002–2006 停发),那几年该档自然缺,不算失败。
 */
export function fetchTreasuryCurve(doFetch = fetchWithTimeout, now = new Date(), startYear = DEFAULT_START_YEAR) {
  return fetchCurve('par-yield-curve-rates', UST_FIRST_YEAR, COL_TO_TENOR, 'UST', doFetch, now, startYear);
}

/** TIPS 实际收益率曲线(5Y–30Y 共 5 档),= FRED DFII 同值但早一个工作日。startYear 同上(长历史传 UST_REAL_FIRST_YEAR)。 */
export function fetchTreasuryRealCurve(doFetch = fetchWithTimeout, now = new Date(), startYear = DEFAULT_START_YEAR) {
  return fetchCurve(
    'par-real-yield-curve-rates',
    UST_REAL_FIRST_YEAR,
    REAL_COL_TO_TENOR,
    'UST real',
    doFetch,
    now,
    startYear,
  );
}
