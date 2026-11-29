import * as XLSX from 'xlsx';
import { fetchWithTimeout } from './http';

// Robert Shiller 官方数据 ie_data.xls(BIFF8,SheetJS 读;月频,1871 起):标普综指月均价、CPI、实际价格、CAPE。
// 主源 shillerdata.com:主页上的下载链接是 img1.wsimg.com/blobby/… 带 ?ver=,每次更新都会变 → 先抓主页找链接,别写死。
// 兜底耶鲁旧址(2026-11 实测只更新到 2023-09,只够历史,最新几年会缺 → 调用方要能分辨)。
const HOME = 'https://shillerdata.com/';
const YALE = 'http://www.econ.yale.edu/~shiller/data/ie_data.xls';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';

/** 一个月:price = 当月日收盘均价(名义;最新那个月是 Shiller 更新文件时的价),cape 缺(早年 NA)为 null。 */
export type ShillerMonth = { date: string; price: number; cape: number | null };
export type ShillerData = { rows: ShillerMonth[]; source: 'shillerdata' | 'yale' };

// 「Data」表第 7 行是列名,0~12 列逐格核对(2026-11 实测版式):版式变了就抛错,别把别的列当成 CAPE。只用到 0 / 1 / 12 列,
// 其余也核是因为列一挪,「P」「CAPE」这几个名字未必跟着出错
const HEADER = [
  'Date',
  'P',
  'D',
  'E',
  'CPI',
  'Fraction',
  'Rate GS10',
  'Price',
  'Dividend',
  'Price',
  'Earnings',
  'Earnings',
  'CAPE',
];
const HEADER_ROW = 7;

export function parseIeData(buf: ArrayBuffer | Buffer): ShillerMonth[] {
  const ws = XLSX.read(buf).Sheets.Data;
  if (!ws) throw new Error('Shiller ie_data:没有 Data 表');
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true });
  const bad = HEADER.flatMap((label, c) => (rows[HEADER_ROW]?.[c] === label ? [] : [`${c}≠${label}`]));
  if (bad.length) throw new Error(`Shiller ie_data:表头对不上(${bad.join(' ')})`);

  // 日期写成小数「年.月」:2025.1 = 2025 年 10 月、2026.01 = 1 月 → 月 = round(小数部分 × 100)
  const out = rows
    .slice(HEADER_ROW + 1)
    .filter((r) => typeof r[0] === 'number' && typeof r[1] === 'number')
    .map((r) => {
      const y = Math.floor(r[0] as number);
      const m = Math.round(((r[0] as number) - y) * 100);
      return {
        date: `${y}-${String(m).padStart(2, '0')}-01`,
        price: r[1] as number,
        cape: typeof r[12] === 'number' ? r[12] : null,
      };
    });

  // 月份要严格递增、月号 1~12:浮点日期解析错一位会让两个月叠在一起
  const broken = out.findIndex(
    (p, i) => !/^(0[1-9]|1[0-2])$/.test(p.date.slice(5, 7)) || (i > 0 && p.date <= out[i - 1]!.date),
  );
  if (!out.length || broken >= 0) throw new Error(`Shiller ie_data:日期列解析异常(第 ${broken} 行)`);
  if (!out.some((p) => p.cape !== null)) throw new Error('Shiller ie_data:CAPE 列一个数都没有');
  return out;
}

async function download(url: string): Promise<ArrayBuffer> {
  const res = await fetchWithTimeout(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Shiller ${res.status} ${url}`);
  return res.arrayBuffer();
}

/** 主页 HTML → 当前 ie_data.xls 的下载地址(协议相对的 //img1.wsimg.com/… 补成 https)。 */
export function ieDataLink(html: string): string | null {
  const href = /href="([^"]*\/ie_data\.xls[^"]*)"/.exec(html)?.[1];
  return href ? new URL(href.replace(/&amp;/g, '&'), HOME).href : null;
}

export async function fetchShillerData(): Promise<ShillerData> {
  try {
    const res = await fetchWithTimeout(HOME, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`shillerdata.com ${res.status}`);
    const link = ieDataLink(await res.text());
    if (!link) throw new Error('shillerdata.com 主页上找不到 ie_data.xls 链接');
    return { rows: parseIeData(await download(link)), source: 'shillerdata' };
  } catch (e) {
    console.warn(`[shiller] shillerdata.com 失败,退回耶鲁旧址(只到 2023-09): ${(e as Error).message}`);
    return { rows: parseIeData(await download(YALE)), source: 'yale' };
  }
}
