import type { Point } from './regime';
import type { ShillerMonth } from '../fetchers/shillerData';

/**
 * 日频 CAPE = 当日实际价格 ÷ E10(十年平均实际盈利)。
 *
 * Shiller 的月度 CAPE_m = 实际价格_m ÷ E10_m,实际价格_m = P_m × CPI_基期 ÷ CPI_m(P_m 是当月日收盘均价)。
 * 同一个月内 E10 与 CPI 不变,所以当日实际价格 ÷ E10_m 化简成 **CAPE_m × P_d ÷ P_m**,不用碰 CPI。
 * 文件最后一个月之后的日子:沿用最后一个月的 E10 与 CPI(即最后一个月的 CAPE_m ÷ P_m),
 * 这就是「E10 向前填充 + 当期价格按最新 CPI 换算」。文件中间缺月 / CAPE 为空的那个月,当月的日点不出(不跨月填)。
 *
 * 校验:一个月内日点的均值 = CAPE_m × (日收盘均值 ÷ P_m),Yahoo 日收盘均值与 Shiller 的 P_m 一致时就等于 CAPE_m。
 */
export function capeDaily(monthly: ShillerMonth[], daily: Point[]): Point[] {
  const usable = monthly.filter((m) => m.cape !== null && m.price > 0);
  const ratio = new Map(usable.map((m) => [m.date.slice(0, 7), m.cape! / m.price]));
  const last = usable.at(-1);
  if (!last) return [];

  const lastMonth = last.date.slice(0, 7);
  const lastRatio = last.cape! / last.price;

  return daily.flatMap((p) => {
    const month = p.date.slice(0, 7);
    const r = month > lastMonth ? lastRatio : ratio.get(month);
    return r === undefined ? [] : [{ date: p.date, value: p.value * r }];
  });
}
