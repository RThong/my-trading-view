import type { Database } from 'bun:sqlite';
import { openDb, migrate } from '../storage/db';
import { insertMarketSeries } from '../storage/repository';
import { ORNN_SKUS, fetchOrnnDaily, type OrnnSku, type OrnnDailyPoint } from '../fetchers/ornnGpu';

// 源晚一到两天:美东 0 点结算,Actions 上 JST 早上那轮(UTC 前一天晚上)最新常是 UTC 前天的点。超过 3 天才算停更。
const STALE_DAYS = 3;

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** 某型号这一轮的问题;没问题返回 undefined。 */
function problemOf(rows: OrnnDailyPoint[], error: string | undefined, todayUtc: string): string | undefined {
  if (error) return `抓取报错 ${error}`;
  if (!rows.length) return '源没给数据(版式变了或型号下架?)';

  const latest = rows
    .map((r) => r.date)
    .sort()
    .at(-1) as string;
  const lag = daysBetween(latest, todayUtc);

  return lag > STALE_DAYS ? `最新 ${latest},落后 ${lag} 天,源可能停更` : undefined;
}

/**
 * 抓 Ornn OCPI 四个型号的近 90 天日值 → market_series 的 ORNN_{sku},整段覆盖写(源事后改值也能跟上)。
 * 单型号各自容错;抓失败 / 没数据 / 最新点落后今天(UTC)超过 STALE_DAYS → 进 problems(每条带型号与原因)。
 * 直接运行:bun run src/server/jobs/ornnGpuSnapshot.ts
 */
export async function updateOrnnGpu(
  db: Database,
  fetchDaily: (sku: OrnnSku) => Promise<OrnnDailyPoint[]> = fetchOrnnDaily,
  todayUtc: string = new Date().toISOString().slice(0, 10),
): Promise<{ total: number; problems: string[] }> {
  const results = await Promise.all(
    ORNN_SKUS.map(async (sku) => {
      try {
        return { sku, rows: await fetchDaily(sku), error: undefined };
      } catch (e) {
        return { sku, rows: [] as OrnnDailyPoint[], error: String((e as Error)?.message ?? e) };
      }
    }),
  );

  results.forEach(({ sku, rows }) => {
    if (rows.length)
      insertMarketSeries(
        db,
        rows.map((r) => ({ seriesId: `ORNN_${sku}`, obsDate: r.date, value: r.value })),
      );
  });

  const problems = results.flatMap(({ sku, rows, error }) => {
    const p = problemOf(rows, error, todayUtc);
    return p ? [`${sku}: ${p}`] : [];
  });

  return { total: results.reduce((n, { rows }) => n + rows.length, 0), problems };
}

if (import.meta.main) {
  const db = openDb();
  migrate(db);
  const { total, problems } = await updateOrnnGpu(db);
  db.close();
  console.log(`Ornn GPU index stored: ${total} rows.${problems.length ? ` 问题:${problems.join('; ')}` : ''}`);
}
