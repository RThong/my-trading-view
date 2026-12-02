# 类 Pine 指标第二版 —— 实施方案

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 旧指标(EMA / 布林带 / MACD / RSI)迁到第一版的参数 schema,编辑器按 schema 自动出参数面板;补上第一版留下的三件事(plot 线宽与右轴价签、按 plot 显隐、改参数丢参数)。

**Architecture:** 指标定义里「周期」不再是特殊字段:`periods` 变成一种参数类型(`kind: 'periods'`),和数值 / 序列参数一起放进 `inputs`;`plots` / `compute` 只收解析好的参数。ChartDoc 只存 `inputs`(只存改过的)与 `hiddenPlots`;旧存档的 `indicator.periods` 载入时并进 `inputs.periods`。线宽 / 价签是 `PlotSpec` 上的两个字段(同 Pine `plot(linewidth, display)`),渲染层按展开时登记的 plot 定义取。

**Tech Stack:** Bun + TypeScript、React、lightweight-charts 5.2、Base UI(shadcn)、`bun test`、Biome。

设计依据:[`docs/pine-like-indicators.md`](pine-like-indicators.md) §5 第 5~7 条;第一版方案 [`docs/pine-like-indicators-v1-plan.md`](pine-like-indicators-v1-plan.md)。

## Global Constraints

- 改完跑 `bun run check`(= typecheck + `bun test` + `bun run lint`),必须全过;lint 带 `--error-on-warnings`。
- **不要 git commit**,等用户发话(AGENTS.md「约定」)。
- 注释用中文,只写「为什么」;声明式优先;业务目录(`web/views`、`web/pages`)禁循环;新函数插在相邻函数的 JSDoc **之前**,别夹在 JSDoc 和函数之间。
- 计算口径不变:EMA / 布林带 / MACD / RSI 用缺省参数时,读数与改动前逐点相同(Task 1 有测试锁)。
- 旧存档兼容:`indicator.periods` 写法照常能载入(并进 `inputs.periods`);旧存档里不合法的 `periods` 仍整张拒收(行为不变)。
- 服务端 8 条攻防序列仍不动(设计文档 §5 第 1 项未定)。
- 第一版已知小问题「源线与进攻腿交易日历不同时背景留黑列」不在本版范围。

## 已定的取舍(写方案时定的,理由见括号)

1. **周期并进 inputs**,不保留 `indicator.periods` 存储位(两处存同一样东西,第一版 `setIndicatorPeriods` 丢 `inputs` 就是这么来的)。
2. **布林带参数**:长度(默认 20)、内层倍数(默认 2)、外层倍数(默认 3);子线 key 仍是 `upper3/upper/lower/lower3`(不变 → 存档里的 `hiddenPlots` 与渲染层 series 不重建)。**MACD 参数**:快 12、慢 26、信号 9。
3. **名字带参数**:`Base` 加 `title(inputs)`(同 TV 图例「RSI 14 close」),`label` 只作菜单名。
4. **数值越界时夹到范围内**(同 TV 输入框),不是丢回默认;`setIndicatorInput` 收到不合 schema 的值不改文档。
5. **按 plot 显隐**存 `indicator.hiddenPlots`(plot key 列表)。编辑器卡片「数据」页每个 plot 一个勾选框;固定面板没有卡片,图例指标行里背景类 plot(攻防的快线 / 慢线)给一个可点的小标签切显隐(线类 plot 只在编辑器里切)。
6. **攻防仍不进「加指标」菜单**(Codex review 2026-12-02 指出):快线用 `ma × (1 ± band)` 判,比值为负时上下界反转(恒为 −1 的比值会一直判防守);ZigZag 百分比反转也要正值。对任意线(VRP、利差这类穿 0 的)加会出假信号。要进菜单先定有符号序列的算法。固定面板「在编辑器中打开」后照样能在数据页改参数。
7. **右轴价签只给攻防的比值和均线开**(`priceLabel: true`,线宽 2);EMA / 布林带等照旧细线无价签(叠在现货上,十来个标签会埋掉现货价签)。
8. **单独藏了布林带上轨或下轨,通道填色跟着不画**:填色夹在两条轨之间,少一条就没有「之间」。
9. **分界线(RSI 30/50/70)属于整个指标**(同 Pine `hline` 不属于某个 plot):挂的那条(最短周期)被单独藏了,就转挂到第一条可见的线上,不跟着消失。

## 文件地图

| 文件 | 动什么 |
|---|---|
| `src/web/chart/indicatorDefs.ts` | `InputSpec` 加 `periods`;`Base` 去 `periods`、加 `title`;`plots(inputs)` / `compute(pts, inputs, ctx)`;四个旧指标改写;`inputsOf` 带 sevenDay;`isInputValue` / `clampInput`;`PlotSpec` 加 `linewidth` / `priceLabel`;删 `periodsOf` / `isNumberInput` |
| `src/web/chart/indicatorDefs.test.ts` | 跟着改写;缺省参数读数不变 |
| `src/web/views/chartDoc/chartDoc.ts` | `Indicator` = `{ id, inputs?, hiddenPlots? }`;旧 `periods` 并进 `inputs`;`setIndicatorInput` / `setPlotHidden`;删 `setIndicatorPeriods` |
| `src/web/views/chartDoc/chartDoc.test.ts` | 兼容旧写法、改参数、显隐 |
| `src/web/views/chartDoc/layerPoints.ts` | `plotsOf` / `indicatorPoints` 改收 inputs;展开时按 `hiddenPlots` 隐藏、登记 plot 定义(`plotSpecOf`) |
| `src/web/views/chartDoc/layerPoints.test.ts` | 测试数据里的 `periods` 改 `inputs`;显隐与 `plotSpecOf` |
| `src/web/views/chartDoc/layerLabel.ts` | `indicatorLabel` 用 `title(inputs)` |
| `src/web/views/chartDoc/useDocChart.ts` | 子线线宽 / 价签按 `plotSpecOf` |
| `src/web/views/chartDoc/Legend.tsx`、`DocChart.tsx`、`src/web/pages/editor/ChartEditorPage.tsx` | 图例背景类 plot 的显隐小标签;`onPlotHidden` 接线 |
| `src/web/pages/editor/hooks/useChartDoc.ts` | `setPeriods` → `setInput`;加 `setPlotHidden` |
| `src/web/pages/editor/components/IndicatorInputs.tsx`(新建) | 按 schema 出参数面板 + plot 勾选框 |
| `src/web/pages/editor/components/LayerCard.tsx` | `PeriodsRow` 换成 `IndicatorInputs`;`CardActions` 跟着改 |
| `src/web/pages/japan/docs.ts` | 两处 `periods: [5]` → `inputs: { periods: [5] }` |
| `docs/pine-like-indicators.md`、`ROADMAP.md` | 完成后记进度 |

---

### Task 1: 周期并进 inputs(定义 + 存储 + 调用方)

一个 task 做完:定义签名一改,`layerPoints` / `layerLabel` / `chartDoc` / 编辑器都得跟着改才能过 typecheck。

**Files:**
- Modify: `src/web/chart/indicatorDefs.ts`、`src/web/chart/indicatorDefs.test.ts`
- Modify: `src/web/views/chartDoc/chartDoc.ts`、`src/web/views/chartDoc/chartDoc.test.ts`
- Modify: `src/web/views/chartDoc/layerPoints.ts`、`src/web/views/chartDoc/layerPoints.test.ts`、`src/web/views/chartDoc/layerLabel.ts`
- Modify: `src/web/pages/editor/hooks/useChartDoc.ts`、`src/web/pages/editor/components/LayerCard.tsx`
- Modify: `src/web/pages/japan/docs.ts`

**Interfaces:**
- Produces:
  - `type InputSpec = { kind: 'number'; title; default: number; min; max; int?: true } | { kind: 'series'; title; default: string } | { kind: 'periods'; title; default: number[] }`
  - `type InputValue = number | string | number[]`;`type Inputs = Record<string, InputValue>`
  - `Base.title: (inputs: Inputs) => string`;`Base.plots: (inputs: Inputs) => PlotSpec[]`;`CloseDef.compute: (pts, inputs: Inputs, ctx: IndicatorCtx) => LinePoint[][]`
  - `IndicatorCtx = { daily: boolean; autoYear: boolean; series: Record<string, LinePoint[]> }`(`inputs` 从 ctx 挪成 compute 的第二个参数)
  - `inputsOf(id, overrides?: Inputs, sevenDay?: boolean): Inputs`(EMA 在 7×24 且没自定义周期时带 365)
  - `isInputValue(spec: InputSpec, v: unknown): boolean`;`clampInput(spec: Extract<InputSpec, { kind: 'number' }>, n: number): number`
  - `type Indicator = { id: IndicatorId; inputs?: Inputs; hiddenPlots?: string[] }`
  - `setIndicatorInput(doc, layerId, key: string, value: InputValue | undefined): ChartDoc`
  - `ChartDocActions.setInput(layerId: string, key: string, value: InputValue | undefined)`
- 删除:`periodsOf`、`isNumberInput`、`Base.periods`、`Indicator.periods`、`setIndicatorPeriods`、`ChartDocActions.setPeriods`

- [ ] **Step 0: 改动前存一份缺省参数的基准输出(对账用,不进仓库)**

在会话 scratchpad 建 `v1-baseline.ts`(用绝对路径 import 仓库文件),**改代码前**跑一次,把第一版四个指标缺省参数的输出存成 JSON;Step 10 之后用新签名再算一遍逐点比:

```ts
// 用法: bun <scratchpad>/v1-baseline.ts <仓库根> <save|check>
const [repo, mode] = process.argv.slice(2);
const defs = await import(`${repo}/src/web/chart/indicatorDefs.ts`);
const file = `${import.meta.dir}/v1-baseline.json`;
const day = (i: number) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
// 普通 / 跨数量级(布林带走对数)/ 穿 0(不取对数)/ 急涨急跌(下轨滤负)四种输入,覆盖布林带的几条分支
const inputs: Record<string, { time: string; value: number }[]> = {
  plain: Array.from({ length: 400 }, (_, i) => ({ time: day(i), value: 100 + 10 * Math.sin(i / 9) + i * 0.1 })),
  wild: Array.from({ length: 400 }, (_, i) => ({ time: day(i), value: 1.05 ** (i / 2) })),
  crossing: Array.from({ length: 400 }, (_, i) => ({ time: day(i), value: i % 50 === 0 ? 0.0003 : Math.sin(i / 7) * 20 })),
  spiky: Array.from({ length: 400 }, (_, i) => ({ time: day(i), value: i % 40 === 20 ? 80 : 12 })),
};
const ids = ['ema', 'bb', 'macd', 'rsi'] as const;
const run = () =>
  Object.fromEntries(
    Object.entries(inputs).flatMap(([name, pts]) =>
      ids.map((id) => {
        const out =
          mode === 'save'
            ? defs.INDICATORS[id].compute(pts, defs.periodsOf(id, undefined), { daily: true, autoYear: false, inputs: {}, series: {} })
            : defs.INDICATORS[id].compute(pts, defs.inputsOf(id), { daily: true, autoYear: false, series: {} });
        return [`${name}/${id}`, out];
      }),
    ),
  );
if (mode === 'save') {
  await Bun.write(file, JSON.stringify(run()));
  console.log('已存基准');
} else {
  const base = await Bun.file(file).json();
  const now = JSON.parse(JSON.stringify(run()));
  const bad = Object.keys(base).filter((k) => JSON.stringify(base[k]) !== JSON.stringify(now[k]));
  console.log(bad.length ? `不一致: ${bad.join(', ')}` : `${Object.keys(base).length} 组逐点相同`);
  process.exit(bad.length ? 1 : 0);
}
```

Run: `bun <scratchpad>/v1-baseline.ts "$PWD" save` → 「已存基准」。

- [ ] **Step 1: 改写 `indicatorDefs.test.ts` 里用到旧签名的测试**

顶部 import 与 ctx:

```ts
import { INDICATORS, inputsOf, isInputValue, seriesInputs, type IndicatorId } from './indicatorDefs';
```

```ts
const ctx = { daily: true, autoYear: false, series: {} };
```

`describe('内置指标表')` 换成下面这段。**注意**:原 describe 末尾的「布林带:跨数量级(>100 倍)的在对数价上算…」那条回归测试要保留,已按新签名改写在下面最后一条。

```ts
describe('内置指标表', () => {
  test('画哪几样与算出几组一一对应(EMA / 布林带 / MACD / RSI)', () => {
    (['ema', 'bb', 'macd', 'rsi'] as const).forEach((id) => {
      const inputs = inputsOf(id);
      expect(INDICATORS[id].compute(pts, inputs, ctx)).toHaveLength(INDICATORS[id].plots(inputs).length);
    });
  });

  test('EMA / RSI 的周期:缺省用 moomoo 那组,写了就照写的;结果与 indicators 同口径', () => {
    expect(inputsOf('ema').periods).toEqual([5, 20, 50, 144, 169, 200]);
    expect(inputsOf('rsi').periods).toEqual([6, 12, 24]);
    expect(inputsOf('ema', { periods: [10, 30] }).periods).toEqual([10, 30]);
    const closes = pts.map((p) => ({ time: p.time, close: p.value }));
    expect(INDICATORS.ema.compute(pts, { periods: [10, 30] }, ctx)).toEqual([ema(closes, 10), ema(closes, 30)]);
    expect(INDICATORS.rsi.compute(pts, { periods: [6] }, ctx)).toEqual([rsi(closes, 6)]);
  });

  test('布林带 / MACD 改参数:与 indicators 同口径;缺省参数读数与第一版相同', () => {
    const closes = pts.map((p) => ({ time: p.time, close: p.value }));
    const [hist, dif, dea] = INDICATORS.macd.compute(pts, { fast: 5, slow: 10, signal: 3 }, ctx);
    const rows = macd(closes, 5, 10, 3);
    expect(dif).toEqual(rows.map((r) => ({ time: r.time, value: r.dif })));
    expect(hist).toEqual(rows.map((r) => ({ time: r.time, value: r.hist })));
    expect(dea).toEqual(rows.map((r) => ({ time: r.time, value: r.dea })));
    // 布林带 10 日、内 1σ / 外 2σ:内层上轨 = 中轨 + 1σ
    const [, upper] = INDICATORS.bb.compute(pts, { length: 10, inner: 1, outer: 2 }, ctx);
    const bars = pts.map((p) => ({ time: p.time, open: p.value, high: p.value, low: p.value, close: p.value }));
    // band(k) = 中轨 + k × (上轨 − 中轨):k = 1 时与 upper 只差浮点舍入,逐点比近似
    const ref = bollinger(bars, 10, 1);
    expect(upper.map((p) => p.time)).toEqual(ref.map((r) => r.time));
    upper.forEach((p, k) => expect(p.value).toBeCloseTo(ref[k].upper, 10));
    expect(INDICATORS.bb.title(inputsOf('bb'))).toBe('布林带 20 (2σ/3σ)');
    expect(INDICATORS.macd.title(inputsOf('macd'))).toBe('MACD 12,26,9');
    expect(INDICATORS.ema.title({ periods: [5, 20] })).toBe('EMA 5/20');
  });

  test('RSI 30/50/70 分界线只挂一条,挂在周期最短(数据最多)的那条上,不管它排第几', () => {
    const hosts = (periods: number[]) =>
      INDICATORS.rsi.plots({ periods }).map((p) => p.refLines?.map((r) => r.price));
    expect(hosts([6, 12, 24])).toEqual([[30, 50, 70], undefined, undefined]);
    expect(hosts([200, 6])).toEqual([undefined, [30, 50, 70]]);
  });

  test('365 年线:7×24 资产的默认那组自动带上、只在日线上有数;自定义周期不自动加,自己写了 365 就照画', () => {
    expect(inputsOf('ema', {}, true).periods).toEqual([5, 20, 50, 144, 169, 200, 365]);
    expect(inputsOf('ema', {}, false).periods).toEqual([5, 20, 50, 144, 169, 200]);
    expect(inputsOf('ema', { periods: [10, 30] }, true).periods).toEqual([10, 30]);
    expect(INDICATORS.ema.plots({ periods: [5, 365] }).map((p) => p.key)).toEqual(['ema5', 'ema365']);
    const two = { periods: [5, 365] };
    expect(INDICATORS.ema.compute(pts, two, { daily: false, autoYear: true, series: {} })[1]).toEqual([]);
    expect(INDICATORS.ema.compute(pts, two, { daily: false, autoYear: false, series: {} })[1].length).toBeGreaterThan(0);
    expect(INDICATORS.ema.compute(pts, two, { daily: true, autoYear: true, series: {} })[1].length).toBeGreaterThan(0);
  });

  test('缺省参数:EMA / RSI / MACD 与 indicators 直接算的逐点相同(读数与第一版不变;布林带见 Step 0 基准对账)', () => {
    const closes = pts.map((p) => ({ time: p.time, close: p.value }));
    expect(INDICATORS.ema.compute(pts, inputsOf('ema'), ctx)).toEqual(
      [5, 20, 50, 144, 169, 200].map((n) => ema(closes, n)),
    );
    expect(INDICATORS.rsi.compute(pts, inputsOf('rsi'), ctx)).toEqual([6, 12, 24].map((n) => rsi(closes, n)));
    const rows = macd(closes, 12, 26, 9);
    const of = (k: 'hist' | 'dif' | 'dea') => rows.map((r) => ({ time: r.time, value: r[k] }));
    expect(INDICATORS.macd.compute(pts, inputsOf('macd'), ctx)).toEqual([of('hist'), of('dif'), of('dea')]);
  });

  test('布林带:跨数量级(>100 倍)的在对数价上算,下轨不贴 0 / 不变负;MACD 柱画成正绿负红柱', () => {
    const bb = inputsOf('bb');
    const wild = pts.map((p, i) => ({ time: p.time, value: 1.05 ** (i / 2) }));
    const lower3 = INDICATORS.bb.compute(wild, bb, ctx)[3];
    expect(lower3.every((p) => p.value > 0)).toBe(true);
    expect(INDICATORS.macd.plots(inputsOf('macd'))[0]).toMatchObject({ key: 'hist', kind: 'signed' });
    expect(INDICATORS.bb.plots(bb).find((p) => p.fillTo)?.fillTo?.key).toBe('lower');
    // 穿 0 的线(VRP、skew、利差):正值之比再大也不取对数,不出 NaN
    const crossing = pts.map((p, i) => ({ time: p.time, value: i % 50 === 0 ? 0.0003 : Math.sin(i / 7) * 20 }));
    const bands = INDICATORS.bb.compute(crossing, bb, ctx);
    expect(bands.every((b) => b.every((p) => Number.isFinite(p.value)))).toBe(true);
    expect(bands[3].some((p) => p.value < 0)).toBe(true); // 穿 0 的线负值是真的,照留
    // 全正的价格线(VIX 这种急涨急跌):下轨算成负价的点滤掉,不把价格轴拉到 0 以下
    const spiky = pts.map((p, i) => ({ time: p.time, value: i % 40 === 20 ? 80 : 12 }));
    const priceBands = INDICATORS.bb.compute(spiky, bb, ctx);
    expect(priceBands.every((b) => b.every((p) => p.value > 0))).toBe(true);
    expect(priceBands[3].length).toBeLessThan(priceBands[0].length);
  });
});
```

(文件顶部 `./indicators` 的 import 补上 `bollinger, macd`。原文件里这个 describe 之后若还有引用 `periodsOf` 的测试,同样换成 `inputsOf(id).periods`。)

`describe('参数 schema')` 里 `isNumberInput` 那条换成:

```ts
  test('isInputValue:数值看范围与整数、周期看个数 / 整数 / 不重复、序列要非空字符串', () => {
    const { ma, off: offSpec } = INDICATORS.attackDefense.inputs ?? {};
    expect(isInputValue(ma, 30)).toBe(true);
    expect(isInputValue(ma, 30.5)).toBe(false);
    expect(isInputValue(ma, 1)).toBe(false);
    expect(isInputValue(ma, '30')).toBe(false);
    expect(isInputValue(offSpec, 30)).toBe(false);
    expect(isInputValue(offSpec, 'SPY')).toBe(true);
    // 解构出来是 InputSpec(不是 | undefined),能直接传给 isInputValue
    const { periods } = INDICATORS.ema.inputs ?? {};
    expect(isInputValue(periods, [5, 20])).toBe(true);
    expect(isInputValue(periods, [])).toBe(false);
    expect(isInputValue(periods, [5, 5])).toBe(false);
    expect(isInputValue(periods, [0])).toBe(false);
    expect(isInputValue(periods, [6.5])).toBe(false);
  });

  test('clampInput:越界夹到范围、整数参数取整', () => {
    const ma = INDICATORS.attackDefense.inputs?.ma;
    if (ma?.kind !== 'number') throw new Error('ma 应是数值参数');
    expect(clampInput(ma, 999)).toBe(250);
    expect(clampInput(ma, 0)).toBe(2);
    expect(clampInput(ma, 30.6)).toBe(31);
  });
```

(import 补 `clampInput`。)

攻防逐点测试里的调用换成:

```ts
  const [ratio, ma, fast, slow] = INDICATORS.attackDefense.compute(pts, inputsOf('attackDefense'), {
    ...ctx,
    series: { off },
  });
```

`describe('无前视')` 换成:

```ts
describe('无前视', () => {
  // 输出全标了 repaints 的(布林带)没有可验的,不生成用例:否则零断言也显示通过
  const ids = (Object.keys(INDICATORS) as IndicatorId[]).filter((id) => {
    const def = INDICATORS[id];
    return !('fromBars' in def) && def.plots(inputsOf(id)).some((p) => !p.repaints);
  });
  test('布林带全是 repaints,不在无前视用例里', () => {
    expect(ids).not.toContain('bb');
    expect(ids).toContain('attackDefense');
  });
  test.each(ids)('%s:不标 repaints 的输出,截到哪天算、那天之前的值都一样', (id) => {
    const def = INDICATORS[id];
    if ('fromBars' in def) return;
    const inputs = inputsOf(id);
    const run = (n: number) => def.compute(pts.slice(0, n), inputs, { ...ctx, series: { off: off.slice(0, n) } });
    const full = run(pts.length);

    [80, 200, 399].forEach((n) => {
      const cutoff = pts[n - 1].time;
      const part = run(n);
      def.plots(inputs).forEach((p, i) => {
        if (p.repaints) return;
        expect(part[i]).toEqual(full[i].filter((q) => q.time <= cutoff));
      });
    });
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `bun test src/web/chart/indicatorDefs.test.ts`
Expected: FAIL —— `isInputValue` / `clampInput` 未导出,`compute` 第二参数类型不对。

- [ ] **Step 3: 改 `indicatorDefs.ts` —— 类型**

`InputSpec` / `InputValue` 换成:

```ts
/**
 * 参数(同 Pine 的 input.*):number 带范围;series = 另一条注册表序列(同 input.source / input.symbol);
 * periods = 一组周期(EMA / RSI 一层画好几条,每条一个周期)。ChartDoc 只存改过的值,parseChartDoc 按这里校验
 */
export type InputSpec =
  | { kind: 'number'; title: string; default: number; min: number; max: number; int?: true }
  | { kind: 'series'; title: string; default: string }
  | { kind: 'periods'; title: string; default: number[] };
export type InputValue = number | string | number[];
export type Inputs = Record<string, InputValue>;
```

`IndicatorCtx` 去掉 `inputs` 字段(只留 `daily` / `autoYear` / `series`)。

`Base` 换成:

```ts
type Base = {
  /** 菜单里的名字 */
  label: string;
  /** 图例 / 卡片上的名字,带实际参数(同 TV 图例「RSI 14 close」) */
  title: (inputs: Inputs) => string;
  /** 默认画在哪:叠在源线那格(overlay),或新开一格(pane)。之后可以像普通图层一样挪格换轴 */
  place: 'overlay' | 'pane';
  /** 画哪几样(与数据无关,先于数据定下 → 渲染层可以先建好 series) */
  plots: (inputs: Inputs) => PlotSpec[];
  /** 参数 schema;没有 = 参数固定 */
  inputs?: Record<string, InputSpec>;
  /** 'D' = 固定在日线上算,周 / 月线取每期最后一个值(同 Pine indicator(timeframe = "D"));缺省按图上的点算 */
  timeframe?: 'D';
};
type CloseDef = Base & {
  /** 按 plots 的顺序给每样的点 */
  compute: (pts: LinePoint[], inputs: Inputs, ctx: IndicatorCtx) => LinePoint[][];
};
```

`closes` 之后加取参数的两个小函数:

```ts
// 参数按 schema 已校验过(parseChartDoc / inputsOf),这里只做类型收窄
function num(inputs: Inputs, k: string): number {
  return Number(inputs[k]);
}
function list(inputs: Inputs, k: string): number[] {
  return inputs[k] as number[];
}
```

- [ ] **Step 4: 改 `indicatorDefs.ts` —— 四个旧指标、攻防、成交量**

`ema` 换成:

```ts
  ema: {
    label: 'EMA',
    title: (i) => `EMA ${list(i, 'periods').join('/')}`,
    place: 'overlay',
    inputs: { periods: { kind: 'periods', title: '周期', default: [5, 20, 50, 144, 169, 200] } },
    plots: (i) =>
      list(i, 'periods').map((n, k) => ({ key: `ema${n}`, title: `EMA${n}`, color: emaColor(n, k), kind: 'line' })),
    compute: (pts, i, { daily, autoYear }) => {
      const c = closes(pts);
      return list(i, 'periods').map((n) => (n === YEAR_EMA && autoYear && !daily ? [] : ema(c, n)));
    },
  },
```

`bb` 换成(注释保留原有的对数 / 滤负值说明):

```ts
  // 只画上下轨:中轨 = SMA,与同周期 EMA 几乎重合,和 EMA 同开时是重复的一条线。
  // 两层:内层(标准布林带,填底色)+ 外层;key 固定为 upper / lower / upper3 / lower3(改倍数不换 key,渲染层不重建、存档里的显隐照用)
  bb: {
    label: '布林带',
    title: (i) => `布林带 ${num(i, 'length')} (${num(i, 'inner')}σ/${num(i, 'outer')}σ)`,
    place: 'overlay',
    inputs: {
      length: { kind: 'number', title: '长度', default: 20, min: 2, max: 500, int: true },
      inner: { kind: 'number', title: '内层倍数', default: 2, min: 0.1, max: 10 },
      outer: { kind: 'number', title: '外层倍数', default: 3, min: 0.1, max: 10 },
    },
    // 是否在 ln(价) 上算、是否滤掉 ≤0 的轨道点,都按全段数据判(needsLogScale / every):截到不同日子可能换口径,所以标 repaints
    plots: (i) => [
      { key: 'upper3', title: `上 ${num(i, 'outer')}σ`, color: BB3_COLOR, kind: 'line', repaints: true },
      {
        key: 'upper',
        title: `上 ${num(i, 'inner')}σ`,
        color: BB_COLOR,
        kind: 'line',
        fillTo: { key: 'lower', color: BB_FILL },
        repaints: true,
      },
      { key: 'lower', title: `下 ${num(i, 'inner')}σ`, color: BB_COLOR, kind: 'line', repaints: true },
      { key: 'lower3', title: `下 ${num(i, 'outer')}σ`, color: BB3_COLOR, kind: 'line', repaints: true },
    ],
    compute: (pts, i) => {
      // (函数体照原样,只把 bollinger(…, 20, 1) 的 20 换成 num(i, 'length'),最后一行换成:)
      // return [band(num(i, 'outer')), band(num(i, 'inner')), band(-num(i, 'inner')), band(-num(i, 'outer'))];
    },
  },
```

实现时 `compute` 函数体复制原 `bb.compute` 的全部内容(`bars` / `log` / `rows` / `toPrice` / `positive` / `band` 及其注释),只改上面注释里写的两处。

`macd` 换成:

```ts
  macd: {
    label: 'MACD',
    title: (i) => `MACD ${num(i, 'fast')},${num(i, 'slow')},${num(i, 'signal')}`,
    place: 'pane',
    inputs: {
      fast: { kind: 'number', title: '快线', default: 12, min: 1, max: 200, int: true },
      slow: { kind: 'number', title: '慢线', default: 26, min: 1, max: 400, int: true },
      signal: { kind: 'number', title: '信号线', default: 9, min: 1, max: 100, int: true },
    },
    plots: () => [
      { key: 'hist', title: 'MACD', color: '#c04fd6', kind: 'signed' },
      { key: 'dif', title: 'DIF', color: '#d89050', kind: 'line' },
      { key: 'dea', title: 'DEA', color: '#3a72ce', kind: 'line' },
    ],
    compute: (pts, i) => {
      const rows = macd(closes(pts), num(i, 'fast'), num(i, 'slow'), num(i, 'signal'));
      const of = (k: 'hist' | 'dif' | 'dea') => rows.map((r) => ({ time: r.time, value: r[k] }));
      return [of('hist'), of('dif'), of('dea')];
    },
  },
```

`rsi` 换成:

```ts
  rsi: {
    label: 'RSI',
    title: (i) => `RSI ${list(i, 'periods').join('/')}`,
    place: 'pane',
    inputs: { periods: { kind: 'periods', title: '周期', default: [6, 12, 24] } },
    plots: (i) => {
      const periods = list(i, 'periods');
      // 分界线挂在周期最短的那条:它暖机最短、数据最多,格里只要有 RSI 就有它(挂在没数据的线上,价位线画不出来)
      const host = periods.indexOf(Math.min(...periods));
      return periods.map((n, k) => ({
        key: `rsi${n}`,
        title: `RSI${n}`,
        color: RSI_COLORS[k % RSI_COLORS.length],
        kind: 'line',
        ...(k === host && { refLines: RSI_LEVELS.map((v) => ({ price: v, title: '' })) }),
      }));
    },
    compute: (pts, i) => list(i, 'periods').map((n) => rsi(closes(pts), n)),
  },
```

`attackDefense`:加 `title: () => '攻防'`;`compute` 签名换成 `(pts, i, { series }) =>`,函数体里 `inputs.ma` / `inputs.band` / `inputs.swing` 换成 `num(i, 'ma')` / `num(i, 'band')` / `num(i, 'swing')`。

`volume`:加 `title: () => '成交量'`(`plots` 本来就不收参数,签名兼容)。

- [ ] **Step 5: 改 `indicatorDefs.ts` —— 工具函数**

删掉 `periodsOf` 与 `isNumberInput`。`inputsOf` 换成:

```ts
/**
 * 实际用的参数:schema 的缺省值,写了的覆盖。
 * 7×24 资产(BTC,一年 365 天都在交易)的 EMA 默认那组再带一条 365 年线(美股一年 ~252 根,365 根没意义);
 * 自定义了周期就不自动加(用户定):要年线就自己写上 365
 */
export function inputsOf(id: IndicatorId, overrides: Inputs = {}, sevenDay = false): Inputs {
  const spec = INDICATORS[id].inputs ?? {};
  const out: Inputs = Object.fromEntries(Object.entries(spec).map(([k, s]) => [k, overrides[k] ?? s.default]));

  return id === 'ema' && sevenDay && overrides.periods === undefined
    ? { ...out, periods: [...list(out, 'periods'), YEAR_EMA] }
    : out;
}
```

`seriesInputs` 的第二个参数类型改成 `Inputs`(函数体不变)。`seriesInputs` 之后加:

```ts
/** 一个参数值合不合 schema(序列参数这里只看是非空字符串,id 格式由 chartDoc 的 isSeriesId 再判) */
export function isInputValue(spec: InputSpec, v: unknown): boolean {
  if (spec.kind === 'series') return typeof v === 'string' && v !== '';
  if (spec.kind === 'periods')
    // 1~1000 的整数,1~10 个、不重复(重复会展开出同 id 的两条子线)
    return (
      Array.isArray(v) &&
      v.length > 0 &&
      v.length <= 10 &&
      v.every((n) => Number.isInteger(n) && n >= 1 && n <= 1000) &&
      new Set(v).size === v.length
    );
  return (
    typeof v === 'number' &&
    Number.isFinite(v) &&
    v >= spec.min &&
    v <= spec.max &&
    (!spec.int || Number.isInteger(v))
  );
}

/** 输入框里打的数夹到范围内、整数参数取整(同 TV 输入框):越界不丢回默认 */
export function clampInput(spec: Extract<InputSpec, { kind: 'number' }>, n: number): number {
  return Math.min(spec.max, Math.max(spec.min, spec.int ? Math.round(n) : n));
}
```

- [ ] **Step 6: 跑 indicatorDefs 测试确认通过**

Run: `bun test src/web/chart/indicatorDefs.test.ts`
Expected: PASS。`bun run typecheck` 此时会在 chartDoc / layerPoints / layerLabel / LayerCard 报错,下面几步处理。

- [ ] **Step 7: 改 `chartDoc.ts` 与测试**

先改测试。`chartDoc.test.ts` 的 import 里 `setIndicatorPeriods` 换成 `setIndicatorInput`。`'改周期写进 indicator.periods…'` 与 `'改周期:非法的(重复)不改'` 两个 test 换成:

```ts
  test('改参数写进 indicator.inputs,只存改过的;清掉回默认;不合 schema 的不改;非指标图层不动', () => {
    const doc = addIndicator(base, 'l1', 'ema');
    const id = doc.panes[0].layers[1].id;
    const set = setIndicatorInput(doc, id, 'periods', [10, 30]);
    expect(findLayer(set, id)?.layer.indicator).toEqual({ id: 'ema', inputs: { periods: [10, 30] } });
    expect(findLayer(setIndicatorInput(set, id, 'periods', undefined), id)?.layer.indicator).toEqual({ id: 'ema' });
    expect(setIndicatorInput(doc, id, 'periods', [5, 5])).toBe(doc);
    expect(setIndicatorInput(doc, id, 'nope', 3)).toBe(doc);
    expect(setIndicatorInput(doc, 'l1', 'periods', [10])).toBe(doc);
  });

  test('改一个参数不丢别的参数(第一版 setIndicatorPeriods 会丢 inputs;显隐的保留在 Task 3 测)', () => {
    const doc = addIndicator(base, 'l1', 'macd');
    // MACD 新开一格,按「带指标的那层」找 id
    const id = doc.panes.flatMap((p) => p.layers).find((x) => x.indicator)?.id ?? '';
    const a = setIndicatorInput(doc, id, 'fast', 5);
    const b = setIndicatorInput(a, id, 'slow', 30);
    expect(findLayer(b, id)?.layer.indicator).toEqual({ id: 'macd', inputs: { fast: 5, slow: 30 } });
  });
```

`'JSON 校验:认识的指标 id、周期…'` 那个 test 里第一行往返用例之后加旧写法兼容:

```ts
    // 旧存档(第二版前)把周期写在 indicator.periods:载入时并进 inputs.periods;inputs 里写了的优先
    expect(parseChartDoc(withInd({ id: 'ema', periods: [5, 20] }))?.panes[0].layers[0].indicator).toEqual({
      id: 'ema',
      inputs: { periods: [5, 20] },
    });
    expect(
      parseChartDoc(withInd({ id: 'ema', periods: [5], inputs: { periods: [9] } }))?.panes[0].layers[0].indicator,
    ).toEqual({ id: 'ema', inputs: { periods: [9] } });
```

原有的 `periods: [0]` / `[]` / `[6.5]` / `[5, 5]` / `bb` 带 periods → `toBeNull()` 几条**保留不改**(旧字段写坏仍整张拒收)。

再改 `chartDoc.ts`。import:

```ts
import {
  INDICATORS,
  isInputValue,
  type IndicatorId,
  type InputSpec,
  type Inputs,
  type InputValue,
} from '../../chart/indicatorDefs';
```

`Indicator` 类型:

```ts
/**
 * 指标:本图层画的不是 series 本身,而是对它算的指标(EMA 一组、布林带、MACD、RSI、攻防;计算见 chart/indicatorDefs)。
 * 同 TradingView 布局里的指标实例:只存 id + 参数,不存代码、不存算出来的数。
 * inputs 只存改过的参数(按指标的 schema 校验);hiddenPlots = 单独藏起来的几样(plot key)。
 * 第二版前周期存在 indicator.periods,载入时并进 inputs.periods(见 withInputs)
 */
export type Indicator = { id: IndicatorId; inputs?: Inputs; hiddenPlots?: string[] };
```

`isIndicator` / `isPeriods` 换成:

```ts
// 旧写法 periods(第二版前):写坏了仍整张拒收(行为照旧),合法的在 canonicalLayer 里并进 inputs。
// inputs 这里不拦:整个字段写坏或逐项不合 schema,都在 canonicalLayer 里丢掉回默认(同留白 / 坏画线,不整张拒收)
function isIndicator(x: unknown): x is Indicator {
  if (!isObj(x) || typeof x.id !== 'string' || !Object.hasOwn(INDICATORS, x.id)) return false;
  const periods = INDICATORS[x.id as IndicatorId].inputs?.periods;

  return x.periods === undefined || (!!periods && isInputValue(periods, x.periods));
}
```

(删掉原 `isPeriods`;`isInt` 若因此无人用,一并删掉。)

`validInputs` 里的判断换成:

```ts
    ([k, v]) => Object.hasOwn(spec, k) && (spec[k].kind === 'series' ? isSeriesId(v) : isInputValue(spec[k], v)),
```

返回类型 `Record<string, InputValue>` 换成 `Inputs`。`withInputs` 换成:

```ts
/** 规范化后的 inputs 字段:旧写法 periods 并进来(inputs 里写了的优先),有合法的才带 */
function withInputs(ind: Indicator): { inputs?: Inputs } {
  const legacy = (ind as { periods?: unknown }).periods;
  // 类型上是对象,但 JSON 里可能是 null / 数组 / 字符串(isIndicator 不拦)
  const raw = { ...(legacy !== undefined && { periods: legacy }), ...(isObj(ind.inputs) ? ind.inputs : {}) };
  const inputs = validInputs(ind.id, raw);
  return inputs ? { inputs } : {};
}
```

`canonicalLayer` 里 indicator 那段换成(`hiddenPlots` 在 Task 3 用,这里先规范化好):

```ts
    ...(l.indicator
      ? { indicator: { id: l.indicator.id, ...withInputs(l.indicator), ...withHiddenPlots(l.indicator) } }
      : {}),
```

`withInputs` 之前加:

```ts
/** 规范化后的 hiddenPlots:只留字符串、去重,空了不带 */
function withHiddenPlots(ind: Indicator): { hiddenPlots?: string[] } {
  const keys = Array.isArray(ind.hiddenPlots) ? [...new Set(ind.hiddenPlots.filter(isStr))] : [];
  return keys.length ? { hiddenPlots: keys } : {};
}
```

`setIndicatorPeriods` 换成:

```ts
/**
 * 改一个参数:value = undefined 清掉回默认。不合 schema 的值不改文档(输入框会退回原值;数值越界由调用方先 clampInput)。
 * 其余参数和显隐原样保留
 */
export function setIndicatorInput(
  doc: ChartDoc,
  layerId: string,
  key: string,
  value: InputValue | undefined,
): ChartDoc {
  const ind = findLayer(doc, layerId)?.layer.indicator;
  const spec: InputSpec | undefined = ind && INDICATORS[ind.id].inputs?.[key];
  if (!ind || !spec) return doc;
  if (value !== undefined && !(spec.kind === 'series' ? isSeriesId(value) : isInputValue(spec, value))) return doc;

  const rest = Object.entries(ind.inputs ?? {}).filter(([k]) => k !== key);
  const inputs = Object.fromEntries(value === undefined ? rest : [...rest, [key, value]]);
  return setLayerField(doc, layerId, 'indicator', { ...ind, inputs });
}
```

(`setLayerField` 会过 `canonicalLayer`,空的 `inputs` 被 `withInputs` 去掉。)

`hasIndicator` 上方注释里「EMA / RSI 一层就能写多个周期,改参数去那一层的「数据」页;布林带、MACD、成交量参数固定,两层就是画两遍一样的」改成「一条线每种指标只加一层:参数在那一层的「数据」页改」。

- [ ] **Step 8: 改 `layerPoints.ts`、`layerLabel.ts` 与测试**

`layerPoints.ts` import 里 `periodsOf` 删掉。`plotsOf` 换成:

```ts
export function plotsOf(l: Layer, sevenDay: boolean): PlotSpec[] {
  if (!l.indicator) return [];
  const { id, inputs } = l.indicator;
  return INDICATORS[id].plots(inputsOf(id, inputs, sevenDay));
}
```

`indicatorPoints` 里:

```ts
  const { id, inputs } = l.indicator!;
```

```ts
  const sig = JSON.stringify([id, inputs, sevenDay, daily]);
```

```ts
      : def.compute(pts, inputsOf(id, inputs, sevenDay), {
          daily,
          // 年线自动带上 = 7×24 且没自定义周期(见 inputsOf)
          autoYear: sevenDay && inputs?.periods === undefined,
          series,
        });
```

`plotsOf` 上方 JSDoc 里「这时 EMA 默认那组才带 365 年线」照留。

`layerLabel.ts`:import 换成 `import { INDICATORS, inputsOf } from '../../chart/indicatorDefs';`,`indicatorLabel` 换成:

```ts
/** 指标名带上实际参数(EMA 5/20/50…,BTC 多一条 365;RSI 6/12/24;布林带 20 (2σ/3σ);MACD 12,26,9) */
export function indicatorLabel(l: Layer, sevenDay: boolean): string {
  if (!l.indicator) return '';
  const { id, inputs } = l.indicator;
  return INDICATORS[id].title(inputsOf(id, inputs, sevenDay));
}
```

`layerPoints.test.ts`:`indicator: { id: 'rsi', periods: [6, 12] }` 换成 `indicator: { id: 'rsi', inputs: { periods: [6, 12] } }`,`indicator: { id: 'ema', periods: [5] }` 换成 `indicator: { id: 'ema', inputs: { periods: [5] } }`。

`src/web/pages/japan/docs.ts` 两处 `indicator: { id: 'ema', periods: [5] }` 换成 `indicator: { id: 'ema', inputs: { periods: [5] } }`。

- [ ] **Step 9: 改编辑器(过渡:周期框改走 setInput,Task 4 再换成通用面板)**

`useChartDoc.ts`:import 里 `setIndicatorPeriods` 换成 `setIndicatorInput`,并从 `indicatorDefs` 引 `type InputValue`;`setPeriods` 换成:

```ts
    setInput: (layerId: string, key: string, value: InputValue | undefined) =>
      edit('改指标参数', (d) => setIndicatorInput(d, layerId, key, value)),
```

`LayerCard.tsx`:`CardActions` 里 `'setPeriods'` 换成 `'setInput'`;import 里 `periodsOf` 换成 `inputsOf`。`PeriodsRow` 换成:

```tsx
// 指标的周期(EMA / RSI):逗号分隔,失焦或回车生效;清空 = 回到默认那组。别的参数 Task 4 的通用面板再做
function PeriodsRow({ layer, sevenDay, actions }: { layer: Layer; sevenDay: boolean; actions: CardActions }) {
  const { id, inputs } = layer.indicator!;
  const spec = INDICATORS[id].inputs?.periods;
  const shown = spec ? (inputsOf(id, inputs, sevenDay).periods as number[]).join(', ') : '';
  const [draft, setDraft] = useState<string | null>(null);
  if (!spec) return <p className="text-neutral-500">{INDICATORS[id].label}:参数固定</p>;

  const commit = () => {
    if (draft === null) return;
    const ns = draft
      .split(/[,，\s]+/)
      .filter(Boolean)
      .map(Number);
    if (draft.trim() === '') actions.setInput(layer.id, 'periods', undefined);
    else actions.setInput(layer.id, 'periods', ns);
    setDraft(null);
  };

  return (
    <label className="flex items-center gap-1.5">
      周期
      <input
        className="h-6 flex-1 rounded border border-neutral-700 bg-neutral-900 px-1.5 text-neutral-200"
        value={draft ?? shown}
        placeholder={spec.kind === 'periods' ? spec.default.join(', ') : ''}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        title="逗号分隔,如 5, 20, 60;清空 = 默认那组"
      />
    </label>
  );
}
```

(合法性由 `setIndicatorInput` 判:不合的不改,框里退回原值。)

- [ ] **Step 10: 全量检查**

Run: `bun run check`
Expected: PASS。`views/regime/docs.test.ts` 会校验固定面板(含期权页 EMA / 布林带、日本页 EMA5)的 ChartDoc 往返。若报某处仍引用 `periodsOf` / `isNumberInput` / `Indicator.periods`,按上面同样方式改。

Run: `bun <scratchpad>/v1-baseline.ts "$PWD" check`
Expected: 「16 组逐点相同」,退出码 0。不一致就停下来查,别放过(缺省参数读数必须与第一版相同)。

---

### Task 2: plot 线宽与右轴价签

**Files:**
- Modify: `src/web/chart/indicatorDefs.ts`(`PlotSpec`、攻防两条线)
- Modify: `src/web/views/chartDoc/layerPoints.ts`(`plotSpecOf`)
- Modify: `src/web/views/chartDoc/useDocChart.ts`(`seriesOptions` 两处 `lastValueVisible`、`createLayerSeries` 的 `lineWidth`)
- Test: `src/web/views/chartDoc/layerPoints.test.ts`

**Interfaces:**
- Produces: `PlotSpec.linewidth?: number`、`PlotSpec.priceLabel?: true`;`plotSpecOf(l: Layer): PlotSpec | undefined`

- [ ] **Step 1: 写失败的测试**

`layerPoints.test.ts` 的 import 加 `plotSpecOf`。在「攻防指标」describe 的「展开」test 末尾加:

```ts
    // 子线带着 plot 定义:渲染层按它定线宽 / 右轴价签(比值、均线是这一格的主线:2px、带价签)
    expect(plotSpecOf(view[0])).toMatchObject({ key: 'ratio', linewidth: 2, priceLabel: true });
    expect(plotSpecOf(view[4])?.key).toBe('slow');
    expect(plotSpecOf(ad.layers[0])).toBeUndefined();
```

- [ ] **Step 2: 跑测试确认失败**

Run: `bun test src/web/views/chartDoc/layerPoints.test.ts`
Expected: FAIL —— `plotSpecOf` 未导出。

- [ ] **Step 3: 实现**

`indicatorDefs.ts` 的 `PlotSpec` 里 `repaints` 之前加:

```ts
  /** 线宽(px,同 Pine plot 的 linewidth);缺省 1:指标叠在主线上,细线压得住 */
  linewidth?: number;
  /** 右轴出最新值标签(同 Pine plot 的 display.price_scale);缺省不出:EMA 一组十来个标签会把现货价签埋掉 */
  priceLabel?: true;
```

攻防 `plots` 里两条线:

```ts
      // 这一格的主线:同普通图层 2px、带右轴价签
      { key: 'ratio', title: '比值', color: '#78716c', kind: 'line', linewidth: 2, priceLabel: true },
      { key: 'ma', title: '均线', color: '#f59e0b', kind: 'line', linewidth: 2, priceLabel: true },
```

`layerPoints.ts`:`expandLayer` 之前加登记表与查询:

```ts
// 子线 → 它的 plot 定义(线宽、价签等画法),展开时登记;子线对象随展开结果缓存,同一份文档拿到的是同一批
const specOfPlot = new WeakMap<Layer, PlotSpec>();
/** 指标子线的 plot 定义;不是子线(用户图层、未展开的指标图层)为 undefined */
export function plotSpecOf(l: Layer): PlotSpec | undefined {
  return specOfPlot.get(l);
}
```

`expandLayer` 里两个分支生成子线对象后都登记。把 `flatMap` 里的回调改成先建对象再登记:

```ts
  return plotsOf(l, sevenDay).flatMap((p): Layer[] => {
    const subs: Layer[] = p.classes
      ? // 背景按类拆成几条 0/1 子线,复用现有 background 画法(一层一个颜色)
        p.classes.map((c, k) => ({
          id: classPlotId(l, p, k),
          series: l.series,
          scale: l.scale,
          color: c.color,
          title: c.title,
          render: { kind: 'background', opacity: c.opacity, ...(p.strip && { strip: true as const }) },
          ...hidden,
        }))
      : [
          {
            id: plotId(l, p),
            series: l.series,
            // 成交量柱挂自己的隐形轴(id 同子线 id,不和别的线共轴):只占格子底部一条,见 useDocChart 的 VOLUME_STRIP
            scale: p.kind === 'volume' ? plotId(l, p) : l.scale,
            color: p.color,
            title: p.title,
            ...(p.kind !== 'line' && { render: { kind: p.kind } }),
            ...(p.refLines && { refLines: p.refLines }),
            ...hidden,
          },
        ];
    subs.forEach((s) => specOfPlot.set(s, p));
    return subs;
  });
```

(`hidden` 在 Task 3 改成按 plot 判;这里照第一版。)

`useDocChart.ts`:import 加 `plotSpecOf`。`seriesOptions` 里 `signed` 分支与折线分支的

```ts
      lastValueVisible: !hidden && !isPlotLayer(layer),
```

两处都换成:

```ts
      lastValueVisible: !hidden && (!isPlotLayer(layer) || !!plotSpecOf(layer)?.priceLabel),
```

折线分支上方那句注释改成「指标子线缺省不出右轴最新值标签(十来个标签会把现货自己的价签埋掉,读数看图例);plot 定义里开了 priceLabel 的照出」。`createLayerSeries` 里:

```ts
    // 指标子线缺省画细线(1px,同旧期权页),让主线 / 蜡烛压得住;plot 定义里写了线宽的照写的
    { ...opts, ...(kind === 'line' && { lineWidth: isPlotLayer(layer) ? (plotSpecOf(layer)?.linewidth ?? 1) : 2 }), priceLineVisible: false },
```

(`lineWidth` 的类型是 lw 的 `LineWidth`(1~4),若 typecheck 报类型不符,写成 `(plotSpecOf(layer)?.linewidth ?? 1) as LineWidth` 并从 `lightweight-charts` 引 `type LineWidth`。)

- [ ] **Step 4: 跑测试确认通过**

Run: `bun test src/web/views/chartDoc/layerPoints.test.ts` → PASS;`bun run check` → PASS。

---

### Task 3: 按 plot 显隐

**Files:**
- Modify: `src/web/views/chartDoc/chartDoc.ts`(`setPlotHidden`)、`chartDoc.test.ts`
- Modify: `src/web/views/chartDoc/layerPoints.ts`(`expandLayer` 的 hidden)、`layerPoints.test.ts`
- Modify: `src/web/views/chartDoc/Legend.tsx`(`Props.onPlotHidden`、`IndicatorRow`)
- Modify: `src/web/views/chartDoc/useDocChart.ts`(布林带填色 effect)
- Modify: `src/web/views/chartDoc/DocChart.tsx`、`src/web/pages/editor/ChartEditorPage.tsx`、`src/web/pages/editor/hooks/useChartDoc.ts`

**Interfaces:**
- Consumes: Task 1 的 `Indicator.hiddenPlots` 与 `withHiddenPlots`
- Produces: `setPlotHidden(doc, layerId, key: string, hidden: boolean): ChartDoc`;`ChartDocActions.setPlotHidden(layerId, key, hidden)`;`Legend` 的 `onPlotHidden: (layerId: string, key: string, hidden: boolean) => void`

- [ ] **Step 1: 写失败的测试**

`chartDoc.test.ts`(import 加 `setPlotHidden`):

```ts
  test('按 plot 显隐:写进 hiddenPlots,再显示就去掉;不动参数;往返不变', () => {
    const added = addIndicator(base, 'l1', 'macd');
    const id = added.panes.flatMap((p) => p.layers).find((x) => x.indicator)?.id ?? '';
    const doc = setIndicatorInput(added, id, 'fast', 5);
    const hid = setPlotHidden(doc, id, 'hist', true);
    expect(findLayer(hid, id)?.layer.indicator).toEqual({ id: 'macd', inputs: { fast: 5 }, hiddenPlots: ['hist'] });
    expect(parseChartDoc(JSON.parse(JSON.stringify(hid)))).toEqual(hid);
    expect(findLayer(setPlotHidden(hid, id, 'hist', false), id)?.layer.indicator).toEqual({
      id: 'macd',
      inputs: { fast: 5 },
    });
    expect(setPlotHidden(doc, 'l1', 'hist', true)).toBe(doc);
    // 改参数不丢显隐
    expect(findLayer(setIndicatorInput(hid, id, 'slow', 30), id)?.layer.indicator).toEqual({
      id: 'macd',
      inputs: { fast: 5, slow: 30 },
      hiddenPlots: ['hist'],
    });
  });
```

`layerPoints.test.ts`「攻防指标」describe 里加:

```ts
  test('hiddenPlots:藏慢线只藏它那四条背景子线,比值、均线、快线照画;整个指标藏了全藏', () => {
    const hid: ChartDoc = {
      v: 1,
      panes: [{ ...ad, layers: [{ ...l, indicator: { id: 'attackDefense', hiddenPlots: ['slow'] } }] }],
    };
    const view = expandIndicators(hid).panes[0].layers;
    expect(view.filter((x) => x.hidden).map((x) => x.id)).toEqual(['l1#slow:0', 'l1#slow:1', 'l1#slow:2', 'l1#slow:3']);
    const all: ChartDoc = { v: 1, panes: [{ ...ad, layers: [{ ...l, hidden: true }] }] };
    expect(expandIndicators(all).panes[0].layers.every((x) => x.hidden)).toBe(true);
  });

  test('分界线属于整个指标:单独藏了挂着 30/50/70 的那条 RSI,转挂到第一条可见的线上', () => {
    const rsi = (hiddenPlots?: string[]): ChartDoc => ({
      v: 1,
      panes: [pane([{ series: 'SPY', indicator: { id: 'rsi', ...(hiddenPlots && { hiddenPlots }) } }])],
    });
    const levels = (doc: ChartDoc) =>
      expandIndicators(doc).panes[0].layers.map((x) => [x.id, x.refLines?.map((r) => r.price) ?? null]);
    expect(levels(rsi())).toEqual([
      ['l1#rsi6', [30, 50, 70]],
      ['l1#rsi12', null],
      ['l1#rsi24', null],
    ]);
    expect(levels(rsi(['rsi6']))).toEqual([
      ['l1#rsi6', null],
      ['l1#rsi12', [30, 50, 70]],
      ['l1#rsi24', null],
    ]);
  });
```

- [ ] **Step 2: 跑测试确认失败**

Run: `bun test src/web/views/chartDoc/chartDoc.test.ts src/web/views/chartDoc/layerPoints.test.ts`
Expected: FAIL —— `setPlotHidden` 未导出;hiddenPlots 不生效。

- [ ] **Step 3: 实现 `chartDoc.ts` 与 `layerPoints.ts`**

`chartDoc.ts`,`setIndicatorInput` 之后:

```ts
/** 单独藏 / 显示指标的一样(plot key);整个指标的显隐仍是图层的 hidden */
export function setPlotHidden(doc: ChartDoc, layerId: string, key: string, hidden: boolean): ChartDoc {
  const ind = findLayer(doc, layerId)?.layer.indicator;
  if (!ind) return doc;

  const rest = (ind.hiddenPlots ?? []).filter((k) => k !== key);
  return setLayerField(doc, layerId, 'indicator', { ...ind, hiddenPlots: hidden ? [...rest, key] : rest });
}
```

`layerPoints.ts` 的 `expandLayer`:删掉 `const hidden = …` 那行,把 `return plotsOf(l, sevenDay).flatMap(…)` 前面改成:

```ts
  const plots = plotsOf(l, sevenDay);
  const off = new Set(l.indicator.hiddenPlots ?? []);
  // 分界线(RSI 30/50/70)属于整个指标(同 Pine hline):挂的那条被单独藏了,就转挂到第一条可见的线上,不跟着一起没
  const levels = plots.find((p) => p.refLines && off.has(p.key))?.refLines;
  const levelHost = levels && plots.find((p) => p.kind === 'line' && !p.classes && !off.has(p.key))?.key;
  const refLinesOf = (p: PlotSpec) => (p.key === levelHost ? levels : off.has(p.key) ? undefined : p.refLines);

  return plots.flatMap((p): Layer[] => {
    // 整个指标藏了,或单独藏了这一样(indicator.hiddenPlots)
    const hidden = (l.hidden || off.has(p.key)) && { hidden: true as const };
```

线类分支里的 `...(p.refLines && { refLines: p.refLines }),` 换成:

```ts
            ...(refLinesOf(p) && { refLines: refLinesOf(p) }),
```

(两个分支里的 `...hidden` 不变。)

`useDocChart.ts` 布林带填色 effect(注释「布林带通道填色:挂在声明了 fillTo 的那条子线上」)里生成 `wanted` 的那段换成:

```ts
    const wanted = doc.panes
      .flatMap((p) => p.layers)
      .flatMap((l) => {
        if (l.hidden) return [];
        const off = new Set(l.indicator?.hiddenPlots ?? []);
        // 单独藏了上轨或下轨:填色夹在两条轨之间,少一条就不画
        return plotsOf(l, allSevenDay(doc)).flatMap((pl) =>
          pl.fillTo && !off.has(pl.key) && !off.has(pl.fillTo.key)
            ? [{ id: plotId(l, pl), other: `${l.id}#${pl.fillTo.key}`, color: pl.fillTo.color }]
            : [],
        );
      });
```

effect 上方注释「隐藏的图层不填」改成「隐藏的图层不填,单独藏了上 / 下轨的也不填」。

- [ ] **Step 4: 图例与接线**

`Legend.tsx` 的 `Props` 加:

```ts
  /** 单独藏 / 显示指标的一样(背景类 plot 在图例里能切,见 IndicatorRow) */
  onPlotHidden: (layerId: string, key: string, hidden: boolean) => void;
```

`Legend` 组件参数解构与 `row` 对象都加上 `onPlotHidden`。`IndicatorRow` 的参数解构加 `onPlotHidden`,函数体换成:

```tsx
function IndicatorRow({ doc, data, hoverTime, onHidden, onPlotHidden, layer: l, pane, info }: RowProps) {
  const plots = plotsOf(l, allSevenDay(doc));
  const off = new Set(l.indicator?.hiddenPlots ?? []);
  return (
    <span className={`${ROW_BG} group pointer-events-auto flex min-w-0 items-center gap-1.5 whitespace-nowrap`}>
      <span className="h-0.5 w-3 rounded" style={{ background: plots[0]?.color }} />
      <NameText text={layerLabel(doc, l, { withShift: false })} />
      <LayerTags pane={pane} layer={l} data={data} />
      {info}
      {plots
        .filter((p) => !p.classes && !off.has(p.key))
        .map((p) => {
          const v = asOfPoint(data[plotId(l, p)]?.display, hoverTime)?.value;
          // 没数(如周线下的 365 年线)不占位
          return v === undefined ? null : (
            <span key={p.key} className="tabular-nums" style={{ color: p.color }}>
              {p.title} {p.kind === 'volume' ? VOLUME_FMT.format(v) : fmtValue(v)}
            </span>
          );
        })}
      {/* 背景类 plot(攻防的快线 / 慢线)没有读数:给个名字,点一下单独显隐(固定面板没有图层卡片,只能在这里切) */}
      {plots
        .filter((p) => p.classes)
        .map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onPlotHidden(l.id, p.key, !off.has(p.key))}
            title={off.has(p.key) ? `显示${p.title}背景` : `隐藏${p.title}背景`}
            className={off.has(p.key) ? 'text-neutral-600 line-through' : 'text-neutral-400 hover:text-neutral-200'}
          >
            {p.title}
          </button>
        ))}
      <HideButton onClick={() => onHidden([l.id], true)} />
    </span>
  );
}
```

`DocChart.tsx`:import 加 `setPlotHidden`;`<Legend …>` 加

```tsx
        onPlotHidden={(id, key, hidden) => setDoc((d) => setPlotHidden(d, id, key, hidden))}
```

`useChartDoc.ts`:import 加 `setPlotHidden`;actions 加

```ts
    setPlotHidden: (layerId: string, key: string, hidden: boolean) =>
      edit(hidden ? '隐藏指标的一项' : '显示指标的一项', (d) => setPlotHidden(d, layerId, key, hidden)),
```

`ChartEditorPage.tsx` 的 `<Legend …>` 加 `onPlotHidden={actions.setPlotHidden}`。

- [ ] **Step 5: 全量检查**

Run: `bun run check` → PASS。

---

### Task 4: 编辑器通用参数面板

**Files:**
- Create: `src/web/pages/editor/components/IndicatorInputs.tsx`
- Modify: `src/web/pages/editor/components/LayerCard.tsx`(删 `PeriodsRow`、`CardActions`、`data` 页)

**Interfaces:**
- Consumes: Task 1 的 `inputsOf` / `clampInput` / `InputSpec` / `ChartDocActions.setInput`;Task 3 的 `ChartDocActions.setPlotHidden`;`NumberField`(`components/NumberField`)、`SeriesSelect`(`components/SeriesSelect`)、`Checkbox`(`components/ui/checkbox`)
- Produces: `IndicatorInputs({ layer, sevenDay, actions }: { layer: Layer; sevenDay: boolean; actions: Pick<ChartDocActions, 'setInput' | 'setPlotHidden'> })`

- [ ] **Step 1: 新建 `IndicatorInputs.tsx`**

```tsx
// 指标的参数面板:按指标定义里的参数 schema 自动出(同 TradingView 指标设置的「输入」页由 input.* 声明生成),
// 下面一组勾选框单独显隐各样(同「样式」页每个 plot 的勾)。参数只存改过的;「默认」= 清掉这一项
import { useState } from 'react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { clampInput, INDICATORS, inputsOf, type InputSpec, type InputValue } from '../../../chart/indicatorDefs';
import type { Layer } from '../../../views/chartDoc/chartDoc';
import { plotsOf } from '../../../views/chartDoc/layerPoints';
import type { ChartDocActions } from '../hooks/useChartDoc';
import { NumberField } from './NumberField';
import { SeriesSelect } from './SeriesSelect';

type Actions = Pick<ChartDocActions, 'setInput' | 'setPlotHidden'>;

export function IndicatorInputs({ layer, sevenDay, actions }: { layer: Layer; sevenDay: boolean; actions: Actions }) {
  const { id, inputs, hiddenPlots } = layer.indicator!;
  const spec = INDICATORS[id].inputs ?? {};
  const shown = inputsOf(id, inputs, sevenDay);
  const off = new Set(hiddenPlots ?? []);
  const plots = plotsOf(layer, sevenDay);

  return (
    <div className="flex flex-col gap-1.5">
      {Object.keys(spec).length === 0 && <p className="text-neutral-500">{INDICATORS[id].label}:参数固定</p>}
      {Object.entries(spec).map(([k, s]) => (
        <div key={k} className="flex items-center gap-1.5">
          <span className="w-16 shrink-0">{s.title}</span>
          <InputField spec={s} value={shown[k]} onCommit={(v) => actions.setInput(layer.id, k, v)} />
          {inputs?.[k] !== undefined && (
            <Button
              variant="ghost"
              size="2xs"
              className="text-neutral-500"
              onClick={() => actions.setInput(layer.id, k, undefined)}
            >
              默认
            </Button>
          )}
        </div>
      ))}
      {/* 只有一样的(成交量)不给勾:藏它 = 藏整个指标,用图层的眼睛 */}
      {plots.length > 1 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-neutral-800 pt-1.5">
          {plots.map((p) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: Checkbox 是 Base UI 的 span role=checkbox,包在 label 里点文字也能勾
            <label key={p.key} className="flex items-center gap-1">
              <Checkbox
                checked={!off.has(p.key)}
                onCheckedChange={(checked) => actions.setPlotHidden(layer.id, p.key, !checked)}
              />
              <span style={{ color: p.color }}>{p.title}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function InputField({
  spec,
  value,
  onCommit,
}: {
  spec: InputSpec;
  value: InputValue;
  onCommit: (v: InputValue | undefined) => void;
}) {
  if (spec.kind === 'number')
    return <NumberField value={Number(value)} onCommit={(n) => onCommit(clampInput(spec, n))} className="w-16" />;
  if (spec.kind === 'series')
    return <SeriesSelect value={String(value)} onChange={onCommit} placeholder="选一条序列" />;
  return <PeriodsField value={value as number[]} onCommit={onCommit} />;
}

// 周期:逗号分隔,失焦或回车生效;清空 = 回到默认那组。不合法(重复、超范围)由 setIndicatorInput 拒收,框里退回原值
function PeriodsField({ value, onCommit }: { value: number[]; onCommit: (v: number[] | undefined) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const ns = draft
      .split(/[,，\s]+/)
      .filter(Boolean)
      .map(Number);
    onCommit(draft.trim() === '' ? undefined : ns);
    setDraft(null);
  };

  return (
    <input
      className="h-6 flex-1 rounded border border-neutral-700 bg-neutral-900 px-1.5 text-neutral-200"
      value={draft ?? value.join(', ')}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
      title="逗号分隔,如 5, 20, 60;清空 = 默认那组"
    />
  );
}
```

(若 Biome 不认那条 `biome-ignore`(规则名不符或不需要),删掉那行注释即可;`Button` 的 `size` 若没有 `2xs`,用 `LayerCard` 里已在用的尺寸。)

- [ ] **Step 2: 接进 `LayerCard.tsx`**

`CardActions` 的 `'setInput'` 之后加 `| 'setPlotHidden'`。import 加 `import { IndicatorInputs } from './IndicatorInputs';`,并删掉不再用的 `inputsOf`(若别处没用)。`data` 页里:

```tsx
                  {layer.indicator ? (
                    <IndicatorInputs layer={layer} sevenDay={allSevenDay(doc)} actions={actions} />
                  ) : (
```

删掉整个 `PeriodsRow` 函数(和它上方的注释)。

- [ ] **Step 3: 全量检查**

Run: `bun run check` → PASS。

---

### Task 5: 验收、文档、review

**Files:**
- Modify: `docs/pine-like-indicators.md`、`ROADMAP.md`

- [ ] **Step 1: 浏览器实测**(dev server 开着;编辑器相关的在**隔离的浏览器上下文**里测,别动用户 localStorage 里的编辑器存档)

1. 「期权」任一 tab:EMA / 布林带隐藏照旧;打开后读数与改动前截图一致;MACD / RSI 格读数不变。
2. 「特色指标 › 攻防」:比值、均线是 2px 且右轴有最新值价签;图例指标行有「快线」「慢线」两个小标签,点「慢线」只藏背景、比值和细带还在,再点恢复。
3. 编辑器:给一条线加 MACD,数据页出「快线 / 慢线 / 信号线」三个框;改快线为 5 → 图例名变「MACD 5,26,9」、读数变;点「默认」回 12;打 999 → 夹到 200。
4. 编辑器:EMA 周期框改「10, 30」生效;打「5, 5」框退回原值;勾掉 EMA30 只藏那一条。
5. 编辑器:「查看 JSON → 导入」一份旧写法 `{"id":"ema","periods":[5,20]}` 的图,能载入,JSON 里变成 `inputs.periods`。
6. 编辑器:攻防从固定面板「在编辑器中打开」,数据页出「进攻腿 / 慢线反转 / 快线均线 / 快线带宽」;进攻腿改成别的序列、均线改 30 都生效;「加指标」菜单里**没有**攻防。
7. 编辑器:布林带单独勾掉「下 2σ」→ 下轨和通道填色一起不画,上轨照画;勾回来填色恢复。
8. 编辑器:RSI 单独勾掉 RSI6 → RSI12 / 24 照画,30 / 50 / 70 三条分界线还在。

- [ ] **Step 2: 文档**

`docs/pine-like-indicators.md` §5 第 5~7 条各标「✅ 第二版已做(日期)」;§5 第 2 项(旧指标迁不迁)标「✅ 第二版已迁(仍在 `web/chart/indicatorDefs`,挪 shared 待第 1 项定)」。§7 后加一段「第二版」状态行,指向本方案。`ROADMAP.md` 后话那条把「完成第一版(攻防)」改成「完成第一版(攻防)与第二版(旧指标迁 schema、参数面板)」。

- [ ] **Step 3: 全量检查 + review**

Run: `bun run check` → PASS。然后跑 code-review-diff,逐条核实后交给用户;**不 commit**,等用户发话。

---

## 自查

- 设计文档 §5 第 5 条(线宽 / 价签)→ Task 2;第 6 条(按 plot 显隐)→ Task 3(存储 + 图例)+ Task 4(编辑器勾选框);第 7 条(改参数丢参数)→ Task 1(`setIndicatorInput` 保留其余字段,`setIndicatorPeriods` 删除),有测试。
- 旧指标迁 schema:EMA / RSI(`periods` 类型)、布林带(长度 + 两层倍数)、MACD(三个周期)→ Task 1;通用面板 → Task 4。
- 兼容:旧 `indicator.periods` 载入并进 `inputs.periods`(Task 1 Step 7 测试);固定面板里的两处 `periods` 写法改掉(Task 1 Step 8)。
- 名字前后一致:`inputsOf(id, overrides, sevenDay)`、`isInputValue`、`clampInput`、`setIndicatorInput`、`setPlotHidden`、`plotSpecOf`、`ChartDocActions.setInput` / `setPlotHidden`、`Legend.onPlotHidden`、`IndicatorInputs`。
- Codex review(2026-12-02)5 条已并入:测试里 `inputs?.periods` 类型过不了(改解构)、攻防对穿 0 的线算法不成立(不进菜单)、单独藏布林带一条轨时填色不对(Task 3 填色跟着两条轨)、藏了最短 RSI 分界线跟着没(Task 3 转挂)、缺省读数没真正对账(Step 0 基准 + 保留布林带回归测试)。
- 已知不做:导出图片的图例仍不列背景类;`positiveScale` 在编辑器侧栏不看 `hiddenPlots`(藏了 MACD 柱仍按有负值判,结论偏保守,不出错);交易日历不同的黑列(Global Constraints)。
