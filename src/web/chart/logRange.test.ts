import { expect, test } from 'bun:test';
import { probeLogFormula, toLogRange } from './logRange';

/** 假的对数轴:按给定公式存内部值,读出时同图表库换回价格并按 minMove 取整 */
function fakeScale(logicalOffset: number, minMove = 0.01) {
  const c = 10 ** -logicalOffset;
  let range = { from: 0, to: 0 };
  const fromLog = (v: number) => 10 ** (v - logicalOffset) - c;
  return {
    setVisibleRange: (r: { from: number; to: number }) => {
      range = r;
    },
    getVisibleRange: () => ({
      from: Math.round(fromLog(range.from) / minMove) * minMove,
      to: Math.round(fromLog(range.to) / minMove) * minMove,
    }),
  };
}

test('探测公式:默认 offset 4,窄区间时图表库加大的 offset(如 7)也能反推出来', () => {
  expect(probeLogFormula(fakeScale(4))).toEqual({ logicalOffset: 4, coordOffset: 1e-4 });
  expect(probeLogFormula(fakeScale(7))).toEqual({ logicalOffset: 7, coordOffset: 1e-7 });
});

test('价格 → 内部值:log10(价格 + coordOffset) + offset,与探测出的公式配套', () => {
  const r = toLogRange({ from: 100, to: 1000 }, { logicalOffset: 4, coordOffset: 1e-4 });
  expect(r.from).toBeCloseTo(Math.log10(100.0001) + 4, 12);
  expect(r.to).toBeCloseTo(Math.log10(1000.0001) + 4, 12);
});
