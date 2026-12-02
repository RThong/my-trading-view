import { fetchWithTimeout } from './http';

// 自建公开数据集 RThong/market-breadth-data(本地 ~/Desktop/workspace/project/market-breadth-data):
// 按点时成分算的指数宽度,含已退市成分、无幸存者偏差;Actions 每个美股交易日收盘后更新。
// 口径:收盘价只调拆股;收盘 > 50 / 200 日均线算在上方,上市不满 N 天也算上方;占比截断到 2 位小数
// —— 与 Barchart $NDTH 逐日一致(2026-12 对过 25 个交易日)。
// 免 key(raw.githubusercontent.com),读时现拉、不落库。
const BASE = 'https://raw.githubusercontent.com/RThong/market-breadth-data/main/data/';

/** 全指数文件(JSON):标普 500 1996 起(约 2MB,gzip 后约 300KB)、纳指 100 2024-03-18 起。 */
export type BreadthFile = 'sp500' | 'ndx100';

const NUMBERS = [
  'members',
  'missing',
  'above_50dma',
  'above_200dma',
  'pct_above_50dma',
  'pct_above_200dma',
  'new_high_52w',
  'new_low_52w',
  'advancers',
  'decliners',
  'unchanged',
  'up_volume',
  'down_volume',
] as const;

export type BreadthField = (typeof NUMBERS)[number];
export type BreadthRow = { date: string } & Record<BreadthField, number>;
export type Point = { date: string; value: number };

/** 先判日期有效再格式化:无效日期(如 13 月)直接 toISOString 会抛 RangeError,吞掉文件名与坏行内容。 */
function isDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;

  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s);
}

/**
 * 逐行核对字段(日期真实存在、数字有限),日期严格升序。
 * 对不上就抛错 —— 那是数据集改了格式,要改这里,不能悄悄当成「拉不到」。
 */
export function parseBreadth(json: unknown, file: BreadthFile): BreadthRow[] {
  if (!Array.isArray(json) || !json.length) throw new Error(`market-breadth-data ${file}:不是非空数组`);

  const rows = json.map((r: Record<string, unknown>) => {
    if (!isDate(r?.date) || !NUMBERS.every((k) => Number.isFinite(r[k]))) {
      throw new Error(`market-breadth-data ${file}:坏行 ${JSON.stringify(r).slice(0, 200)}`);
    }
    return r as BreadthRow;
  });
  const unordered = rows.slice(1).find((r, i) => r.date <= rows[i].date);

  if (unordered) throw new Error(`market-breadth-data ${file}:日期不是严格升序(${unordered.date})`);

  return rows;
}

export async function fetchBreadth(
  file: BreadthFile,
  doFetch: typeof fetchWithTimeout = fetchWithTimeout,
): Promise<BreadthRow[]> {
  const res = await doFetch(`${BASE}${file}.json`, {}, 30_000);
  if (!res.ok) throw new Error(`market-breadth-data ${file} ${res.status}`);

  return parseBreadth(await res.json(), file);
}

const SECTOR_HEADER =
  'date,sector,members,missing,above_50dma,above_200dma,pct_above_50dma,pct_above_200dma,new_high_52w,new_low_52w,advancers,decliners,unchanged,up_volume,down_volume';

/**
 * 行业文件(每天每行业一行,1998 起)只取 `pct_above_200dma` 一列、`from` 之后的行 → 按行业分组的序列。
 * 读 CSV 不读 JSON:JSON 原始 22MB / 8 万行,每次刷新整份解析校验太重;CSV 约 6MB,且先按日期丢掉不要的行再校验。
 * 表头逐字核对;保留行的日期、数值要合法;同一行业日期严格升序(重复的一天会让前端图表 setData 报错)。
 */
export function parseSectorPct200(csv: string, from: string): Map<string, Point[]> {
  const [head, ...lines] = csv.replace(/\r?\n$/, '').split(/\r?\n/);

  if (head !== SECTOR_HEADER) throw new Error(`market-breadth-data sp500-sectors:表头变了「${head.slice(0, 80)}」`);

  const kept = lines.filter((l) => l.slice(0, 10) >= from).map((l) => l.split(','));
  const bad = kept.find(
    ([date, sector, , , , , , pct]) => !isDate(date) || !sector || !Number.isFinite(Number(pct)) || pct === '',
  );

  if (bad) throw new Error(`market-breadth-data sp500-sectors:坏行「${bad.join(',').slice(0, 200)}」`);

  const groups = Map.groupBy(kept, ([, sector]) => sector);
  const series = new Map(
    [...groups].map(([sector, rows]) => [
      sector,
      rows.map(([date, , , , , , , pct]) => ({ date, value: Number(pct) })),
    ]),
  );
  const unordered = [...series].find(([, pts]) => pts.slice(1).some((p, i) => p.date <= pts[i].date));

  if (unordered) throw new Error(`market-breadth-data sp500-sectors:${unordered[0]} 的日期不是严格升序`);
  if (!series.size) throw new Error(`market-breadth-data sp500-sectors:${from} 之后一行都没有`);

  return series;
}

export async function fetchSectorPct200(
  from: string,
  doFetch: typeof fetchWithTimeout = fetchWithTimeout,
): Promise<Map<string, Point[]>> {
  const res = await doFetch(`${BASE}sp500-sectors.csv`, {}, 30_000);
  if (!res.ok) throw new Error(`market-breadth-data sp500-sectors ${res.status}`);

  return parseSectorPct200(await res.text(), from);
}
