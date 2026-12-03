import { fetchWithTimeout } from './http';

// 财政部日报 DTS(Daily Treasury Statement)的 TGA 日终余额。免 key JSON,T+1(当天下午发前一个工作日),2005-10 起。
// 只单独展示:净流动性公式仍用周三时点的 FRED WDTGAL(与 WALCL 同口径),别拿这条替换,也别拼「日度净流动性」(WALCL 是周频)。
// ⚠️ 账户名改过三次,取值字段也跟着变(实测):
//   ~2021-09-30  「Federal Reserve Account」              → close_today_bal
//   2021-10 ~ 2022「Treasury General Account (TGA)」       → close_today_bal
//   之后          「Treasury General Account (TGA) Closing Balance」→ open_today_bal(close_today_bal 为 null;
//                 字段名看着反常,但这一行本身就是收盘余额,财政部数据字典也这么写)
const URL = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance';
const PAGE_SIZE = 10000;

export type Point = { date: string; value: number };
// 空余额源里是字符串 "null" 不是 JSON null:靠 Number(raw) 得 NaN 滤掉,别改成 raw !== null 判空
type Row = { record_date: string; account_type: string; open_today_bal: string | null; close_today_bal: string | null };

const FIELD_BY_ACCOUNT: Record<string, 'open_today_bal' | 'close_today_bal'> = {
  'Federal Reserve Account': 'close_today_bal',
  'Treasury General Account (TGA)': 'close_today_bal',
  'Treasury General Account (TGA) Closing Balance': 'open_today_bal',
};

/** 源单位百万美元 → 十亿美元(与 netLiquidity / reserves 同单位)。同一天出现两个不同值即抛(账户名又改了的信号)。 */
export function parseTga(rows: Row[]): Point[] {
  const points = rows.flatMap((r) => {
    const field = FIELD_BY_ACCOUNT[r.account_type];
    const raw = field ? r[field] : null;
    const v = Number(raw);
    return raw && Number.isFinite(v) ? [{ date: r.record_date, value: v / 1000 }] : [];
  });
  if (!points.length) throw new Error('DTS TGA:一行都没认出来(账户名改了?)');

  const byDate = Map.groupBy(points, (p) => p.date);
  // 源里有的每一天都得认出余额:只查「总共认出过」挡不住最新几天改名 —— 旧历史照样有点,序列会悄悄停更
  const unrecognized = rows.find((r) => !byDate.has(r.record_date));
  if (unrecognized) throw new Error(`DTS TGA:${unrecognized.record_date} 认不出余额行(账户名改了?)`);
  const conflict = [...byDate].find(([, ps]) => new Set(ps.map((p) => p.value)).size > 1);
  if (conflict) throw new Error(`DTS TGA:${conflict[0]} 有多个不同余额`);

  return [...byDate.values()].map((ps) => ps[0]).sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchTga(doFetch: typeof fetchWithTimeout = fetchWithTimeout): Promise<Point[]> {
  const page = async (n: number) => {
    const qs = new URLSearchParams({
      fields: 'record_date,account_type,open_today_bal,close_today_bal',
      sort: 'record_date',
      'page[size]': String(PAGE_SIZE),
      'page[number]': String(n),
    });
    const res = await doFetch(`${URL}?${qs}`, {}, 30_000);
    if (!res.ok) throw new Error(`DTS TGA ${res.status}`);
    return (await res.json()) as { data: Row[]; meta: { 'total-pages': number } };
  };

  // 全段约 1.7 万行(每天 3~4 个账户行):先拉第一页拿总页数,其余并发
  const first = await page(1);
  const rest = await Promise.all(Array.from({ length: first.meta['total-pages'] - 1 }, (_, i) => page(i + 2)));
  return parseTga([first, ...rest].flatMap((p) => p.data));
}
