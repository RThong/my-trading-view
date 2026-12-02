import { describe, expect, test } from 'bun:test';
import { attackDefenseSeries } from '../../shared/calc/attackDefense';
import type { LinePoint } from './core';
import { INDICATORS, inputsOf, isNumberInput, periodsOf, seriesInputs, type IndicatorId } from './indicatorDefs';
import { ema, rsi } from './indicators';

const pts = Array.from({ length: 400 }, (_, i) => ({
  time: new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10),
  value: 100 + 10 * Math.sin(i / 9) + i * 0.1,
}));
// 攻防的进攻腿:摆幅约 16%,比值能走出 ≥10% 的 ZigZag 拐点
const off = pts.map((p, i) => ({ time: p.time, value: 50 + 8 * Math.cos(i / 13) + i * 0.05 }));
const ctx = { daily: true, autoYear: false, inputs: {}, series: {} };
// 顶层具名函数要写 function 声明(biome-plugins/function-declaration.grit,对测试文件也生效)
function dated(p: LinePoint[]) {
  return p.map((x) => ({ date: x.time, value: x.value }));
}

describe('内置指标表', () => {
  test('画哪几样与算出几组一一对应(EMA / 布林带 / MACD / RSI)', () => {
    for (const id of ['ema', 'bb', 'macd', 'rsi'] as const) {
      const ps = periodsOf(id, undefined);
      expect(INDICATORS[id].compute(pts, ps, ctx)).toHaveLength(INDICATORS[id].plots(ps).length);
    }
  });

  test('EMA / RSI 的周期:缺省用 moomoo 那组,写了就照写的;结果与 indicators 同口径', () => {
    expect(periodsOf('ema', undefined)).toEqual([5, 20, 50, 144, 169, 200]);
    expect(periodsOf('rsi', undefined)).toEqual([6, 12, 24]);
    expect(periodsOf('ema', [10, 30])).toEqual([10, 30]);
    const closes = pts.map((p) => ({ time: p.time, close: p.value }));
    expect(INDICATORS.ema.compute(pts, [10, 30], ctx)).toEqual([ema(closes, 10), ema(closes, 30)]);
    expect(INDICATORS.rsi.compute(pts, [6], ctx)).toEqual([rsi(closes, 6)]);
  });

  test('RSI 30/50/70 分界线只挂一条,挂在周期最短(数据最多)的那条上,不管它排第几', () => {
    const hosts = (periods: number[]) => INDICATORS.rsi.plots(periods).map((p) => p.refLines?.map((r) => r.price));
    expect(hosts([6, 12, 24])).toEqual([[30, 50, 70], undefined, undefined]);
    expect(hosts([200, 6])).toEqual([undefined, [30, 50, 70]]);
  });

  test('365 年线:7×24 资产的默认那组自动带上、只在日线上有数;自定义周期不自动加,自己写了 365 就照画', () => {
    expect(periodsOf('ema', undefined, true)).toEqual([5, 20, 50, 144, 169, 200, 365]);
    expect(periodsOf('ema', undefined, false)).toEqual([5, 20, 50, 144, 169, 200]);
    expect(periodsOf('ema', [10, 30], true)).toEqual([10, 30]);
    expect(INDICATORS.ema.plots([5, 365]).map((p) => p.key)).toEqual(['ema5', 'ema365']);
    expect(INDICATORS.ema.compute(pts, [5, 365], { daily: false, autoYear: true, inputs: {}, series: {} })[1]).toEqual(
      [],
    );
    expect(
      INDICATORS.ema.compute(pts, [5, 365], { daily: false, autoYear: false, inputs: {}, series: {} })[1].length,
    ).toBeGreaterThan(0);
    expect(
      INDICATORS.ema.compute(pts, [5, 365], { daily: true, autoYear: true, inputs: {}, series: {} })[1].length,
    ).toBeGreaterThan(0);
  });

  test('布林带:跨数量级(>100 倍)的在对数价上算,下轨不贴 0 / 不变负;MACD 柱画成正绿负红柱', () => {
    const wild = pts.map((p, i) => ({ time: p.time, value: 1.05 ** (i / 2) }));
    const lower3 = INDICATORS.bb.compute(wild, [], ctx)[3];
    expect(lower3.every((p) => p.value > 0)).toBe(true);
    expect(INDICATORS.macd.plots([])[0]).toMatchObject({ key: 'hist', kind: 'signed' });
    expect(INDICATORS.bb.plots([]).find((p) => p.fillTo)?.fillTo?.key).toBe('lower');
    // 穿 0 的线(VRP、skew、利差):正值之比再大也不取对数,不出 NaN
    const crossing = pts.map((p, i) => ({ time: p.time, value: i % 50 === 0 ? 0.0003 : Math.sin(i / 7) * 20 }));
    const bands = INDICATORS.bb.compute(crossing, [], ctx);
    expect(bands.every((b) => b.every((p) => Number.isFinite(p.value)))).toBe(true);
    expect(bands[3].some((p) => p.value < 0)).toBe(true); // 穿 0 的线负值是真的,照留
    // 全正的价格线(VIX 这种急涨急跌):下轨算成负价的点滤掉,不把价格轴拉到 0 以下
    const spiky = pts.map((p, i) => ({ time: p.time, value: i % 40 === 20 ? 80 : 12 }));
    const priceBands = INDICATORS.bb.compute(spiky, [], ctx);
    expect(priceBands.every((b) => b.every((p) => p.value > 0))).toBe(true);
    expect(priceBands[3].length).toBeLessThan(priceBands[0].length);
  });
});

describe('参数 schema', () => {
  test('inputsOf:缺省值并入,写了的覆盖;seriesInputs 只列序列类型', () => {
    expect(inputsOf('attackDefense')).toEqual({ off: 'qqq', swing: 0.1, ma: 20, band: 0.03 });
    expect(inputsOf('attackDefense', { ma: 30 })).toMatchObject({ ma: 30, swing: 0.1 });
    expect(seriesInputs('attackDefense')).toEqual([['off', 'qqq']]);
    expect(seriesInputs('attackDefense', { off: 'SPY' })).toEqual([['off', 'SPY']]);
    expect(seriesInputs('ema')).toEqual([]);
  });

  test('isNumberInput:范围、整数、类型都要对', () => {
    const { ma, off: offSpec } = INDICATORS.attackDefense.inputs ?? {};
    expect(isNumberInput(ma, 30)).toBe(true);
    expect(isNumberInput(ma, 30.5)).toBe(false);
    expect(isNumberInput(ma, 1)).toBe(false);
    expect(isNumberInput(ma, '30')).toBe(false);
    expect(isNumberInput(offSpec, 30)).toBe(false);
  });
});

test('攻防:与服务端 attackDefenseSeries 逐点相同(固定面板换成指标前后读数不变)', () => {
  const ref = attackDefenseSeries(dated(pts), dated(off));
  const [ratio, ma, fast, slow] = INDICATORS.attackDefense.compute(pts, [], {
    ...ctx,
    inputs: inputsOf('attackDefense'),
    series: { off },
  });
  const onDays = (s: { date: string; value: number }[]) => s.filter((p) => p.value === 1).map((p) => p.date);
  const classDays = (s: LinePoint[], k: number) => s.filter((p) => p.value === k).map((p) => p.time);

  expect(dated(ratio)).toEqual(ref.ratio);
  expect(dated(ma)).toEqual(ref.ma);
  expect(classDays(fast, 0)).toEqual(onDays(ref.fastDefense));
  expect(classDays(fast, 1)).toEqual(onDays(ref.fastOffense));
  expect(classDays(slow, 0)).toEqual(onDays(ref.zigDefense));
  expect(classDays(slow, 1)).toEqual(onDays(ref.zigOffense));
  expect(classDays(slow, 2)).toEqual(onDays(ref.zigDefensePending));
  expect(classDays(slow, 3)).toEqual(onDays(ref.zigOffensePending));
  // 测试数据要真走出过拐点,否则上面几条全是空数组、什么也没验
  expect(classDays(slow, 0).length).toBeGreaterThan(0);
  expect(classDays(fast, 1).length).toBeGreaterThan(0);
});

// 同 AGENTS.md「无前视」:某天的值只能用截到那天的数据。不标 repaints 的输出,截到第 n 天算与全段算,前 n 天必须逐点相同。
// 标了 repaints 的(ZigZag 拐点回贴、布林带按全段定是否取对数)跳过 —— 它们会改写历史,报警不能挂在上面
describe('无前视', () => {
  // 输出全标了 repaints 的(布林带)没有可验的,不生成用例:否则零断言也显示通过
  const ids = (Object.keys(INDICATORS) as IndicatorId[]).filter((id) => {
    const def = INDICATORS[id];
    return !('fromBars' in def) && def.plots(periodsOf(id, undefined)).some((p) => !p.repaints);
  });
  test('布林带全是 repaints,不在无前视用例里', () => {
    expect(ids).not.toContain('bb');
    expect(ids).toContain('attackDefense');
  });
  test.each(ids)('%s:不标 repaints 的输出,截到哪天算、那天之前的值都一样', (id) => {
    const def = INDICATORS[id];
    if ('fromBars' in def) return;
    const ps = periodsOf(id, undefined);
    const run = (n: number) =>
      def.compute(pts.slice(0, n), ps, { ...ctx, inputs: inputsOf(id), series: { off: off.slice(0, n) } });
    const full = run(pts.length);

    [80, 200, 399].forEach((n) => {
      const cutoff = pts[n - 1].time;
      const part = run(n);
      def.plots(ps).forEach((p, i) => {
        if (p.repaints) return;
        expect(part[i]).toEqual(full[i].filter((q) => q.time <= cutoff));
      });
    });
  });
});
