/**
 * 美股交易日工具。lastClosedTradingDate():本地按 ET 推算最近已收盘交易日,只跳周末、不认假期
 * (要认假期的用数据源给的交易日,如 CBOE 期权链文件里的成交时间)。
 * 「已收盘」判定:美东 16:00 前视为当日未收盘。
 */

/** 把某瞬间换算成美东(America/New_York)的日期与小时。 */
export function nyParts(now: Date): { date: string; hour: number } {
  const m = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  // 某些 Node/Bun 下午夜会返回 '24' 而非 '00',归一化。
  return { date: `${m.year}-${m.month}-${m.day}`, hour: Number(m.hour) % 24 };
}

/** getUTCDay() → 退回到上一个周五要减几天(0 = 周日、6 = 周六),工作日不在表里。 */
const WEEKEND_BACK_TO_FRIDAY: Record<number, number> = { 0: 2, 6: 1 };

/**
 * 按 ET 本地推算最近已收盘交易日。
 * 规则:ET 未到 16:00 先回退一天;再跨过周六/周日。**不认交易所节假日**
 * (节假日会得到上一个周五/周四,可能差一天)。
 */
export function lastClosedTradingDate(now: Date = new Date()): string {
  const { date, hour } = nyParts(now);
  const [y, mo, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (hour < 16) dt.setUTCDate(dt.getUTCDate() - 1);
  dt.setUTCDate(dt.getUTCDate() - (WEEKEND_BACK_TO_FRIDAY[dt.getUTCDay()] ?? 0));
  return dt.toISOString().slice(0, 10);
}
