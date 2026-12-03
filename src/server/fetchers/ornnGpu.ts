import { fetchWithTimeout } from './http';

// Ornn Compute Price Index(OCPI):neocloud **实际成交**的 GPU 租赁价,按成交量加权、剔除极端值,
// 每天美东 0 点结算一次(彭博代码 ORNNH100 等)。方法论:data.ornn.com/methodology。
// 免费层免 key,每个型号只给**最近 90 天**日值(`access: "public-3mo"`),完整历史要付费 → 每轮整段覆盖写库攒历史。
// ⚠️ 型号用源的 gpu_type 原文(`H100 SXM`,不是 `H100`),写错回 404 而不是空数组。
// ⚠️ 结算日含周末(每个日历日一个点);时间戳是美东 0 点(04:00Z / 05:00Z),取 UTC 日期即是结算日。
const BASE = 'https://data.ornn.com/api/public-index/gpu';

export const ORNN_GPUS = {
  H100: 'H100 SXM',
  H200: 'H200',
  B200: 'B200',
  B300: 'B300',
} as const;
export type OrnnSku = keyof typeof ORNN_GPUS;
export const ORNN_SKUS = Object.keys(ORNN_GPUS) as OrnnSku[];

export type OrnnDailyPoint = { date: string; value: number };

type OrnnHistory = {
  success?: boolean;
  data?: Array<{ timestamp?: unknown; index_value?: unknown }>;
};

/** 解析 index-history 响应;版式不对(success 不为 true / data 不是数组 / 某行缺字段)即抛,不悄悄丢点。 */
export function parseOrnnHistory(body: OrnnHistory, sku: OrnnSku): OrnnDailyPoint[] {
  if (body.success !== true || !Array.isArray(body.data)) {
    throw new Error(`Ornn ${sku} 响应版式不对(success / data 缺失)`);
  }

  const rows = body.data.map((r) => {
    const ts = typeof r.timestamp === 'string' ? r.timestamp : '';
    const value = r.index_value;
    if (!/^\d{4}-\d{2}-\d{2}T0[45]:00:00/.test(ts) || typeof value !== 'number' || !(value > 0)) {
      throw new Error(`Ornn ${sku} 有一行解析不出:${JSON.stringify(r)}`);
    }
    return { date: ts.slice(0, 10), value };
  });

  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchOrnnDaily(sku: OrnnSku, doFetch = fetchWithTimeout): Promise<OrnnDailyPoint[]> {
  const res = await doFetch(`${BASE}/${encodeURIComponent(ORNN_GPUS[sku])}/index-history`);
  if (!res.ok) throw new Error(`Ornn ${sku} 下载失败:${res.status}`);

  return parseOrnnHistory((await res.json()) as OrnnHistory, sku);
}
