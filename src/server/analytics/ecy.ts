import type { Point } from './regime';

/**
 * 超额 CAPE 收益率(ECY,Excess CAPE Yield)= 100 / CAPE − 实际 10Y(%)。
 *
 * 读法:≈ 股权风险溢价 − 实际增长 g 的**代理**,不是 ERP 本身(CAPE 盈利是 10 年实际均值,不含增长预期)。
 *
 * 配对口径:月度 CAPE 是**当月均价**算的(Shiller ie_data 主源;当月那行是 Shiller 更新文件那天的快照价),
 * 所以实际利率也取同一日历月的日度均值,而不是月初那一天的点。同月若有多行(multpl 兜底时当月有「1 日」与「当天」两行),
 * 每行都配当月至今的日均。该月实际利率一个点都没有就不出点(不前向填充)。日频版见 routes/regime 的 ecyDaily。
 */
export function excessCapeYield(cape: Point[], real10: Point[]): Point[] {
  const byMonth = Map.groupBy(real10, (p) => p.date.slice(0, 7));

  return cape.flatMap((c) => {
    const month = byMonth.get(c.date.slice(0, 7));
    if (!month?.length || c.value <= 0) return [];

    const realAvg = month.reduce((s, p) => s + p.value, 0) / month.length;
    return [{ date: c.date, value: 100 / c.value - realAvg }];
  });
}
