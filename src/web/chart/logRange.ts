/**
 * lightweight-charts 5.2 对数轴的 setVisibleRange 补丁。
 *
 * 图表库不对称:`priceScale().getVisibleRange()` 返回前把内部范围换回价格,`setVisibleRange()` 却把传进去的数
 * 原样当内部值 —— 而对数轴的内部值是 `log10(价格 + coordOffset) + logicalOffset`。传真实价格进去,价格 150 会被当成
 * 「对数 150」,轴一下飞到 10 的一百多次方,线跑出视野(2026-12 浏览器实测:3.97~88 → 0.93~1.5e84)。
 *
 * 公式里的两个常数随价格区间变(区间宽 ≥ 1 时 logicalOffset = 4、coordOffset = 1e-4,更窄时按位数加大),
 * 而且图表库只在自动缩放真正重算时才换公式 —— 从外面按区间去猜,窄区间会被 getVisibleRange 的取整骗,
 * 双击刚恢复自动、还没重算时也会猜错。所以不猜,**探测**:设一个已知内部值、读回价格反推 logicalOffset。
 */
export type LogFormula = { logicalOffset: number; coordOffset: number };

type Range = { from: number; to: number };
type ScaleApi = { setVisibleRange(r: Range): void; getVisibleRange(): Range | null };

// 探测用的内部值:价格 = 10^(PROBE − logicalOffset),offset 在 4~20 之间时读回 ≥ 1e10,minMove 取整影响不了反推
const PROBE = 30;

/**
 * 探测这根对数轴当前用的公式。⚠️ 会把轴设成一个探测范围(并切成手动),调用方必须紧接着在同一帧设回要的范围 ——
 * 图表库在下一帧才画,中间那一下看不见。读不出合理值返回 null。
 */
export function probeLogFormula(ps: ScaleApi): LogFormula | null {
  ps.setVisibleRange({ from: PROBE - 1, to: PROBE });
  const p = ps.getVisibleRange()?.to;
  if (!p || !Number.isFinite(p) || p <= 0) return null;

  const logicalOffset = Math.round(PROBE - Math.log10(p));
  return logicalOffset >= 4 && logicalOffset <= PROBE - 6 ? { logicalOffset, coordOffset: 10 ** -logicalOffset } : null;
}

function toLog(price: number, f: LogFormula): number {
  const m = Math.abs(price);
  if (m < 1e-15) return 0;

  const res = Math.log10(m + f.coordOffset) + f.logicalOffset;
  return price < 0 ? -res : res;
}

/** 价格区间 → 对数轴 setVisibleRange 要的内部值(同图表库 toLog,别改) */
export function toLogRange(range: Range, f: LogFormula): Range {
  return { from: toLog(range.from, f), to: toLog(range.to, f) };
}
