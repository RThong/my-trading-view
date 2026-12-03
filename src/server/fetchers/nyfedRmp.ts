import { fetchWithTimeout } from './http';

// 纽约联储公开市场操作台每月的国债二级市场购买**计划量**:储备管理购买(RMP)+ 再投资。
// 只有页面文字里有(「Monthly Operation Amounts」表,每期一行一句话),没有结构化接口;
// markets API 的逐场成交不区分 RMP 和再投资,拆不出来。读时现拉、不落库(页面带全部历史)。
// 起点钉在 2022-10:之前是 QE(2020-03 ~ 2022-03,按周 / 日的大额购买,既不是 RMP 也不是再投资),
// 阶梯线不能断开,带上 2019~2020 那段 RMP 会被一路拖平到 2022,不画。
const URL =
  'https://www.newyorkfed.org/markets/domestic-market-operations/monetary-policy-implementation/treasury-securities/treasury-securities-operational-details';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const SINCE = '2022-10-01';
// 当期计划每月中旬挂出;最新一期起始日比今天早这么多天还没换 = 页面停更 / 改版
const STALE_DAYS = 45;

export type Point = { date: string; value: number };
export type RmpPlan = { start: string; end: string; reinvest: number; rmp: number };

// 句式 → (再投资, RMP, 句中应有几笔「$… billion」),单位十亿美元。0 只来自明确写了「没有」的句子;一句都匹配不上就抛,不补 0
const PHRASES: { re: RegExp; parse: (m: RegExpMatchArray) => [number, number, number] }[] = [
  {
    // 「approximately $17.6 billion in reinvestment purchases and an additional approximately $10 billion in reserve management purchases」
    // 「… and no reserve management purchases」
    re: /approximately \$([\d.]+) billion in reinvestment purchases and (?:no reserve management purchases|(?:an additional )?(?:approximately )?\$([\d.]+) billion in reserve management purchases)/,
    parse: (m) => [Number(m[1]), m[2] ? Number(m[2]) : 0, m[2] ? 2 : 1],
  },
  { re: /will not conduct any Treasury securities operations/, parse: () => [0, 0, 0] },
  // 小额操作是操作测试(约 1.5 亿美元),不是再投资
  { re: /small value operations of approximately \$[\d.]+ million/, parse: () => [0, 0, 0] },
];
// 句中「$… billion」比句式吃进去的多 = 还有别的购买(如国库券 / 息票两笔 RMP),只取第一组会偏小;
// 记 0 的句子另查 reserve management 字样
const BILLION = /\$[\d.]+ billion/g;

function isoDate(mdy: string) {
  const [m, d, y] = mdy.split('/');
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

function text(h: string) {
  return h
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 解析计划表 → 每期一行(SINCE 起,按起始日升序)。认不出的句式、两期重叠、一期都没有都抛。 */
export function parseRmpPlans(html: string): RmpPlan[] {
  const at = html.indexOf('Operation Period Details');
  if (at < 0) throw new Error('纽约联储 RMP:找不到计划表(页面改版?)');

  const rows = [...html.slice(at).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) =>
    [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1])),
  );
  const plans = rows.flatMap((cells) => {
    const cell = cells[0] ?? '';
    const period = /^(\d{1,2}\/\d{1,2}\/\d{4}) - (\d{1,2}\/\d{1,2}\/\d{4})$/.exec(cell);
    // 期间格对不上标准格式:只放过「抽得出 m/d/y 日期且都早于 SINCE 那年」的旧行(2020 年的单日行)和整行空的行;
    // 抽不出日期(改写成英文月份 / 首格空了)或年份在 SINCE 那年及以后 = 新写法,抛
    if (!period) {
      if (!cells.some(Boolean)) return [];
      const years = [...cell.matchAll(/\b\d{1,2}\/\d{1,2}\/(?:(\d{4})|(\d{2}))\b/g)].map((m) =>
        m[1] ? Number(m[1]) : 2000 + Number(m[2]),
      );
      if (!years.length || years.some((y) => y >= Number(SINCE.slice(0, 4)))) {
        throw new Error(`纽约联储 RMP:期间格式认不出「${cell}」`);
      }
      return [];
    }
    if (isoDate(period[1]) < SINCE) return [];

    const sentence = cells[1] ?? '';
    const hit = PHRASES.map((p) => ({ p, m: sentence.match(p.re) })).find((x) => x.m);
    if (!hit?.m) throw new Error(`纽约联储 RMP:${period[1]} 那期句式认不出「${sentence.slice(0, 120)}」`);

    const [reinvest, rmp, billions] = hit.p.parse(hit.m);
    const extraRmp = billions === 0 && sentence.includes('reserve management');
    if ((sentence.match(BILLION)?.length ?? 0) !== billions || extraRmp) {
      throw new Error(`纽约联储 RMP:${period[1]} 那期句子里还有句式没吃进去的金额「${sentence.slice(0, 120)}」`);
    }
    return [{ start: isoDate(period[1]), end: isoDate(period[2]), reinvest, rmp }];
  });
  if (!plans.length) throw new Error('纽约联储 RMP:计划表一期都没认出来');

  const sorted = plans.toSorted((a, b) => a.start.localeCompare(b.start));
  const overlap = sorted.slice(1).find((p, i) => p.start <= sorted[i].end);
  if (overlap) throw new Error(`纽约联储 RMP:${overlap.start} 那期与上一期重叠`);
  // 非零那期之后断档(>7 天,正常衔接最多隔一个周末加假日):阶梯会把非零值拖过空当,当页面漏行处理、抛。
  // 前一期是 0 的空当放过 —— 2022~2024 小额操作隔月才有一行,那几个空月本来就没有购买
  const gap = sorted
    .slice(1)
    .find(
      (p, i) => (sorted[i].rmp || sorted[i].reinvest) && Date.parse(p.start) - Date.parse(sorted[i].end) > 7 * 864e5,
    );
  if (gap) throw new Error(`纽约联储 RMP:${gap.start} 那期之前有空当,上一期还在买(页面漏行?)`);

  return sorted;
}

export async function fetchRmpPlans(
  doFetch: typeof fetchWithTimeout = fetchWithTimeout,
  now = new Date(),
): Promise<{ rmp: Point[]; reinvest: Point[] }> {
  const res = await doFetch(URL, { headers: { 'User-Agent': UA } }, 30_000);
  if (!res.ok) throw new Error(`纽约联储 RMP ${res.status}`);

  const plans = parseRmpPlans(await res.text());
  const latest = plans.at(-1)?.start ?? '';
  if (now.getTime() - Date.parse(`${latest}T00:00:00Z`) > STALE_DAYS * 864e5) {
    throw new Error(`纽约联储 RMP:最新一期还是 ${latest} 起,页面像是停更了`);
  }

  // 每期一个点落在起始日,前端按阶梯画(两期之间值不变);表里空着的月份 = 那月没有购买计划,阶梯沿用上一期的 0
  return {
    rmp: plans.map((p) => ({ date: p.start, value: p.rmp })),
    reinvest: plans.map((p) => ({ date: p.start, value: p.reinvest })),
  };
}
