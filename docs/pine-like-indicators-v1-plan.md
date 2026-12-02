# 类 Pine 指标第一版 —— 实施方案

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把「特色指标 › 攻防」下格从 8 个图层拼成的过渡方案，改成一个带参数 schema 的指标图层，读数与现在逐点相同。

**Architecture:** 沿用现有内置指标表 `web/chart/indicatorDefs`(一个指标 = 表里一项，ChartDoc 只存 id + 参数)，补四样能力：参数 schema(含「序列」类型，解决多输入)、`timeframe: 'D'`(固定日线算)、类别型背景 plot(一个 plot 每天给一个类别，渲染时在内存里拆成几条 0/1 子线，复用现有 `background` 画法)、`repaints` 声明 + 通用无前视测试。攻防的计算直接复用 `shared/calc/attackDefense` 与 `shared/calc/zigzag`。

**Tech Stack:** Bun + TypeScript、React、lightweight-charts 5.2、`bun test`、Biome。

设计依据见 [`docs/pine-like-indicators.md`](pine-like-indicators.md)(§3 借什么、§4 草图、§5 第一版后再定的事)。

## Global Constraints

- 改完跑 `bun run check`(= typecheck + `bun test` + `bun run lint`)，必须全过；lint 带 `--error-on-warnings`。
- **不要 git commit**，等用户发话(AGENTS.md「约定」)。下文每个 Task 末尾的「检查点」只跑测试，不提交。
- 注释用中文，只写「为什么」；声明式优先(map / filter / flatMap)，业务目录(`web/views`、`web/pages`)禁循环，计算目录(`web/chart`、`shared/calc`)允许。
- 服务端那 8 条攻防序列(`xlpQqq` / `xlpQqqMa20` / `adZig*` 四条 / `adFast*` 两条)、`seriesMeta` 登记、`/api/regime` 输出**全部保留不动**(设计文档 §5)。
- 指标定义第一版留在 `web/chart/indicatorDefs.ts`(和现有 EMA 等同处、带颜色)；挪进 `shared/` 等设计文档 §5 第 1 / 2 项定了再做。
- 攻防不进编辑器「加指标」菜单(参数设置面板第一版不做)；只在固定面板的 ChartDoc 里用，「在编辑器中打开」后照常能画。
- 验收：新指标在攻防 tab 上画出的比值、均线、快线细带、慢线背景，与服务端那 8 条序列逐日相同(最后一天除外：前端 Yahoo 盘中可能多一根)。

## 文件地图

| 文件 | 动什么 |
|---|---|
| `src/web/chart/indicatorDefs.ts` | 参数 schema 类型与工具函数；`PlotSpec` 加 `background` / `classes` / `strip` / `repaints`；`IndicatorCtx` 加 `inputs` / `series`；`Base` 加 `inputs` / `timeframe`；新增 `attackDefense` 一项；布林带标 `repaints` |
| `src/web/chart/indicatorDefs.test.ts` | ctx 补字段；攻防与服务端算法逐点相同；通用无前视测试 |
| `src/web/views/chartDoc/chartDoc.ts` | `Indicator` 加 `inputs`；`isIndicator` 按 schema 校验；规范化保留 `inputs` |
| `src/web/views/chartDoc/chartDoc.test.ts` | 参数校验与往返 |
| `src/web/views/chartDoc/layerPoints.ts` | `layerRequests`(含序列输入)；固定日线取数与按周期取末值；类别 plot 展开成 0/1 子线；缓存；`positiveScale`、`allSevenDay` 认新东西 |
| `src/web/views/chartDoc/layerPoints.test.ts` | 请求、展开、日 / 周线数据 |
| `src/web/views/chartDoc/DocChart.tsx`、`src/web/pages/editor/RenderPage.tsx`、`src/web/pages/editor/ChartEditorPage.tsx` | `layerRequest` 换成 `layerRequests`；DocChart 的缺数 / 沿用提示按图层对请求 |
| `src/web/views/chartDoc/useDocChart.ts` | 背景色带 effect 改读展开后的文档 |
| `src/web/views/chartDoc/Legend.tsx` | 指标行不列类别子线的读数 |
| `src/web/pages/featured/attackDefense.ts` | 下格 8 层换成 1 个指标图层，删掉不再用的常量 |
| `docs/pine-like-indicators.md`、`ROADMAP.md` | 第一版完成后更新状态 |

---

### Task 1: 指标定义 —— 参数 schema、固定日线、类别 plot、重绘声明、攻防一项

**Files:**
- Modify: `src/web/chart/indicatorDefs.ts`
- Modify: `src/web/views/chartDoc/layerPoints.ts`(只改 `indicatorPoints` 的一处调用，让类型过；Task 3 再正式接)
- Test: `src/web/chart/indicatorDefs.test.ts`

**Interfaces:**
- Produces:
  - `type IndicatorId = 'ema' | 'bb' | 'macd' | 'rsi' | 'volume' | 'attackDefense'`
  - `INDICATOR_IDS`(菜单清单，**不含** `attackDefense`)
  - `type InputSpec = { kind: 'number'; title: string; default: number; min: number; max: number; int?: true } | { kind: 'series'; title: string; default: string }`
  - `type InputValue = number | string`
  - `type PlotClass = { title: string; color: string; opacity: number }`
  - `PlotSpec.kind` 加 `'background'`；`PlotSpec` 加 `classes?: PlotClass[]`、`strip?: true`、`repaints?: true`
  - `IndicatorCtx` 加 `inputs: Record<string, InputValue>`、`series: Record<string, LinePoint[]>`
  - `Base` 加 `inputs?: Record<string, InputSpec>`、`timeframe?: 'D'`
  - `inputsOf(id: IndicatorId, overrides?: Record<string, InputValue>): Record<string, InputValue>`
  - `seriesInputs(id: IndicatorId, overrides?: Record<string, InputValue>): [string, string][]`
  - `isNumberInput(spec: InputSpec, v: unknown): boolean`
  - 类别 plot 的点值 = `classes` 下标(0 起)，不属于任何一类的日子不出点

- [ ] **Step 1: 改测试顶部的公共数据，加一条「进攻腿」和日期换算**

`src/web/chart/indicatorDefs.test.ts` 顶部换成：

```ts
import { describe, expect, test } from 'bun:test';
import { attackDefenseSeries } from '../../shared/calc/attackDefense';
import { INDICATORS, inputsOf, isNumberInput, periodsOf, seriesInputs, type IndicatorId } from './indicatorDefs';
import { ema, rsi } from './indicators';
import type { LinePoint } from './core';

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
```

文件里另外两处 ctx 字面量 `{ daily: false, autoYear: true }`、`{ daily: false, autoYear: false }`、`{ daily: true, autoYear: true }` 各补上 `, inputs: {}, series: {}`。

- [ ] **Step 2: 写失败的测试(参数工具、攻防逐点相同、通用无前视)**

追加到 `src/web/chart/indicatorDefs.test.ts` 末尾：

```ts
describe('参数 schema', () => {
  test('inputsOf:缺省值并入,写了的覆盖;seriesInputs 只列序列类型', () => {
    expect(inputsOf('attackDefense')).toEqual({ off: 'qqq', swing: 0.1, ma: 20, band: 0.03 });
    expect(inputsOf('attackDefense', { ma: 30 })).toMatchObject({ ma: 30, swing: 0.1 });
    expect(seriesInputs('attackDefense')).toEqual([['off', 'qqq']]);
    expect(seriesInputs('attackDefense', { off: 'SPY' })).toEqual([['off', 'SPY']]);
    expect(seriesInputs('ema')).toEqual([]);
  });

  test('isNumberInput:范围、整数、类型都要对', () => {
    const ma = INDICATORS.attackDefense.inputs!.ma;
    expect(isNumberInput(ma, 30)).toBe(true);
    expect(isNumberInput(ma, 30.5)).toBe(false);
    expect(isNumberInput(ma, 1)).toBe(false);
    expect(isNumberInput(ma, '30')).toBe(false);
    expect(isNumberInput(INDICATORS.attackDefense.inputs!.off, 30)).toBe(false);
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
  const ids = (Object.keys(INDICATORS) as IndicatorId[]).filter((id) => !('fromBars' in INDICATORS[id]));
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
```

- [ ] **Step 3: 跑测试确认失败**

Run: `bun test src/web/chart/indicatorDefs.test.ts`
Expected: FAIL —— `inputsOf` / `seriesInputs` / `isNumberInput` 未导出，`INDICATORS.attackDefense` 不存在。

- [ ] **Step 4: 改 `indicatorDefs.ts` —— 类型与工具函数**

文件头部 import 改成：

```ts
import { needsLogScale, type Bar, type LinePoint } from './core';
import { SIGNED_DOWN, SIGNED_UP, volumeColor } from './palette';
import { bollinger, ema, macd, rsi } from './indicators';
import { FAST_BAND, FAST_MA, fastRegime, ratioSeries, SWING_PCT } from '../../shared/calc/attackDefense';
import { zigzagRegimes } from '../../shared/calc/zigzag';
```

`IndicatorId` / `INDICATOR_IDS` 换成：

```ts
export type IndicatorId = 'ema' | 'bb' | 'macd' | 'rsi' | 'volume' | 'attackDefense';
/** 编辑器「加指标」菜单列的。攻防第一版只在固定面板用(参数设置面板没做),不进菜单;JSON 校验认 INDICATORS 的全部键 */
export const INDICATOR_IDS: readonly IndicatorId[] = ['ema', 'bb', 'macd', 'rsi', 'volume'];

/**
 * 参数(同 Pine 的 input.*):number 带范围;series = 另一条注册表序列(同 input.source / input.symbol),
 * 指标除了源线还要读的腿(攻防的进攻腿)。ChartDoc 只存改过的值,parseChartDoc 按这里校验
 */
export type InputSpec =
  | { kind: 'number'; title: string; default: number; min: number; max: number; int?: true }
  | { kind: 'series'; title: string; default: string };
export type InputValue = number | string;

/** 背景类 plot 的一类(同 Pine bgcolor 在几个常量色之间选色):点值 = 这一类在 classes 里的下标 */
export type PlotClass = { title: string; color: string; opacity: number };
```

`PlotSpec` 换成：

```ts
/** 一个指标画的一样东西:一条线,或一组柱(MACD 柱),或背景色带。fillTo = 与另一条之间填色(布林带 2σ 通道) */
export type PlotSpec = {
  key: string;
  title: string;
  color: string;
  /** volume = 成交量柱:挂自己的隐形轴、只占格子底部一条(同 TradingView 的 Volume),画在线和蜡烛下面。
   *  background = 背景色带:点值是 classes 下标,渲染时按类拆成几条 0/1 背景子线(见 layerPoints 的 expandLayer) */
  kind: 'line' | 'signed' | 'volume' | 'background';
  fillTo?: { key: string; color: string };
  /** 挂在这条上的水平参考线(RSI 30/50/70):一组只挂一条,挂多条会在同一格重复画 */
  refLines?: { price: number; title: string }[];
  /** background 的各类 */
  classes?: PlotClass[];
  /** background:只画底部细带(同 render.background.strip) */
  strip?: true;
  /** 会改写历史(同 Pine「画回过去」):截到某天算出的那天值,可能和用全段算的不同。报警不能挂在这种输出上 */
  repaints?: true;
};
```

`IndicatorCtx` 换成：

```ts
export type IndicatorCtx = {
  /** 当前是日线 */
  daily: boolean;
  /** 365 年线是默认那组自动带上的(7×24 资产、没自定义周期):这种只在日线上画(周线 365 根 ≈ 7 年,没意义);
   *  用户自己写了 365 就照画 */
  autoYear: boolean;
  /** 参数(缺省值已并入,见 inputsOf) */
  inputs: Record<string, InputValue>;
  /** 序列参数取到的点,键 = inputs 里 kind: 'series' 的参数名(和源线同周期、同平移) */
  series: Record<string, LinePoint[]>;
};
```

`Base` 里 `plots` 之后加两个字段：

```ts
  /** 参数 schema;没有 = 只有 periods(或参数固定) */
  inputs?: Record<string, InputSpec>;
  /** 'D' = 固定在日线上算,周 / 月线取每期最后一个值(同 Pine indicator(timeframe = "D"));缺省按图上的点算 */
  timeframe?: 'D';
```

文件末尾(`periodsOf` 之后)加：

```ts
/** 实际用的参数:schema 的缺省值,写了的覆盖 */
export function inputsOf(id: IndicatorId, overrides: Record<string, InputValue> = {}): Record<string, InputValue> {
  const spec = INDICATORS[id].inputs ?? {};
  return Object.fromEntries(Object.entries(spec).map(([k, s]) => [k, overrides[k] ?? s.default]));
}

/** 序列参数:[参数名, 注册表 id],按 schema 的顺序(取数请求与 ctx.series 都按它对) */
export function seriesInputs(id: IndicatorId, overrides: Record<string, InputValue> = {}): [string, string][] {
  const spec = INDICATORS[id].inputs ?? {};
  const values = inputsOf(id, overrides);
  return Object.keys(spec)
    .filter((k) => spec[k].kind === 'series')
    .map((k) => [k, String(values[k])]);
}

/** 数值参数合不合 schema(序列参数的 id 格式由 chartDoc 的 isSeriesId 判) */
export function isNumberInput(spec: InputSpec, v: unknown): boolean {
  return (
    spec.kind === 'number' &&
    typeof v === 'number' &&
    Number.isFinite(v) &&
    v >= spec.min &&
    v <= spec.max &&
    (!spec.int || Number.isInteger(v))
  );
}
```

- [ ] **Step 5: 布林带四个 plot 标 `repaints`**

`bb.plots` 换成(注释写清理由)：

```ts
    // 是否在 ln(价) 上算、是否滤掉 ≤0 的轨道点,都按全段数据判(needsLogScale / every):截到不同日子可能换口径,所以标 repaints
    plots: () => [
      { key: 'upper3', title: '上 3σ', color: BB3_COLOR, kind: 'line', repaints: true },
      {
        key: 'upper',
        title: '上 2σ',
        color: BB_COLOR,
        kind: 'line',
        fillTo: { key: 'lower', color: BB_FILL },
        repaints: true,
      },
      { key: 'lower', title: '下 2σ', color: BB_COLOR, kind: 'line', repaints: true },
      { key: 'lower3', title: '下 3σ', color: BB3_COLOR, kind: 'line', repaints: true },
    ],
```

- [ ] **Step 6: 加攻防一项**

在 `INDICATORS` 的 `volume` 之前插入(常量放在 `RSI_LEVELS` 之后)：

```ts
// 攻防配色(原 pages/featured/attackDefense 的取值):防守绿、进攻红,同全站涨绿跌红;
// 慢线已确认的深一些、末段待定(拐点还没确认,随时可能被改写)浅一些;快线细带用近实色,和背景分得开
const AD_CONFIRMED = 0.35;
const AD_PENDING = 0.15;
const AD_STRIP = 0.9;
const REGIME_CLASS = { defense: 0, offense: 1 } as const;
```

```ts
  // 攻防(XLP / QQQ 比值 + ZigZag 慢线 + 均线滞回快线,算法与参数依据见 shared/calc/attackDefense)。
  // 源线 = 防守腿;进攻腿是序列参数。固定日线算:ZigZag 和 20 日均线在周 K 上重算会变样,周 / 月线只取每期最后一天的比值和均线
  attackDefense: {
    label: '攻防',
    place: 'pane',
    timeframe: 'D',
    inputs: {
      off: { kind: 'series', title: '进攻腿', default: 'qqq' },
      swing: { kind: 'number', title: '慢线反转', default: SWING_PCT, min: 0.02, max: 0.5 },
      ma: { kind: 'number', title: '快线均线', default: FAST_MA, min: 2, max: 250, int: true },
      band: { kind: 'number', title: '快线带宽', default: FAST_BAND, min: 0.001, max: 0.2 },
    },
    // 同一格里排前面的画在上层:快线细带要压在慢线背景上面,否则半透明背景盖上去混色
    plots: () => [
      { key: 'ratio', title: '比值', color: '#78716c', kind: 'line' },
      { key: 'ma', title: '均线', color: '#f59e0b', kind: 'line' },
      {
        key: 'fast',
        title: '快线',
        color: SIGNED_UP,
        kind: 'background',
        strip: true,
        classes: [
          { title: '快线防守', color: SIGNED_UP, opacity: AD_STRIP },
          { title: '快线进攻', color: SIGNED_DOWN, opacity: AD_STRIP },
        ],
      },
      {
        key: 'slow',
        title: '慢线',
        color: SIGNED_UP,
        kind: 'background',
        // ZigZag 拐点确认后回贴到极值日,末段待定随时改写
        repaints: true,
        classes: [
          { title: '防守', color: SIGNED_UP, opacity: AD_CONFIRMED },
          { title: '进攻', color: SIGNED_DOWN, opacity: AD_CONFIRMED },
          { title: '防守(待定)', color: SIGNED_UP, opacity: AD_PENDING },
          { title: '进攻(待定)', color: SIGNED_DOWN, opacity: AD_PENDING },
        ],
      },
    ],
    compute: (pts, _periods, { inputs, series }) => {
      const dated = (p: LinePoint[]) => p.map((x) => ({ date: x.time, value: x.value }));
      const ratio = ratioSeries(dated(pts), dated(series.off ?? []));
      const fast = fastRegime(ratio, Number(inputs.ma), Number(inputs.band));
      const zones = zigzagRegimes(ratio, Number(inputs.swing));

      return [
        ratio.map((r) => ({ time: r.date, value: r.value })),
        fast.flatMap((f) => (f.ma === null ? [] : [{ time: f.date, value: f.ma }])),
        fast.flatMap((f) => (f.regime === 'neutral' ? [] : [{ time: f.date, value: REGIME_CLASS[f.regime] }])),
        zones.flatMap((z) =>
          z.regime === 'neutral' ? [] : [{ time: z.date, value: REGIME_CLASS[z.regime] + (z.pending ? 2 : 0) }],
        ),
      ];
    },
  },
```

- [ ] **Step 7: 让 `layerPoints` 的调用先过类型(Task 3 再正式接序列参数)**

`src/web/views/chartDoc/layerPoints.ts` 的 import 加 `inputsOf`：

```ts
import { INDICATORS, inputsOf, periodsOf, type PlotPoint, type PlotSpec } from '../../chart/indicatorDefs';
```

`indicatorPoints` 里的 `def.compute(...)` 调用换成：

```ts
      : def.compute(pts, periodsOf(id, periods, sevenDay), {
          daily,
          autoYear: sevenDay && !periods,
          inputs: inputsOf(id),
          series: {},
        });
```

- [ ] **Step 8: 跑测试确认通过**

Run: `bun test src/web/chart/indicatorDefs.test.ts`
Expected: PASS(含 `无前视` 下 ema / bb / macd / rsi / attackDefense 五个用例)。若 `ema` 或 `rsi` 的无前视用例失败，说明它们的实现看了未来，停下来报告，不要给它们标 `repaints` 了事。

- [ ] **Step 9: 检查点**

Run: `bun run typecheck`
Expected: 只可能在 `chartDoc.ts` 报 `IndicatorId` 相关错误(Task 2 处理)；其它文件不应有新错误。

---

### Task 2: ChartDoc 存参数与校验

**Files:**
- Modify: `src/web/views/chartDoc/chartDoc.ts`(`Indicator` 类型、`isIndicator`、规范化函数里 `indicator` 那段)
- Test: `src/web/views/chartDoc/chartDoc.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `INDICATORS`、`InputValue`、`InputSpec`、`isNumberInput`
- Produces: `type Indicator = { id: IndicatorId; periods?: number[]; inputs?: Record<string, InputValue> }`

- [ ] **Step 1: 写失败的测试**

在 `chartDoc.test.ts` 的「JSON 校验:认识的指标 id…」那个 test 之后加：

```ts
  // 同留白 / 坏画线:不合法的参数只丢那一项(回默认),不整张拒收 —— 以后收窄参数范围,旧存档(自建 tab 在 localStorage)照样能开
  test('JSON 校验:指标参数逐项过 schema,不合法的丢掉回默认;往返不变', () => {
    const withInd = (indicator: unknown) => ({
      v: 1,
      panes: [
        {
          id: 'p1',
          stretch: 1,
          scales: sc,
          layers: [{ id: 'l1', series: 'XLP', scale: 'right', color: '#3987e5', indicator }],
        },
      ],
    });
    const ok = withInd({ id: 'attackDefense', inputs: { ma: 30, off: 'SPY' } });
    expect(parseChartDoc(JSON.parse(JSON.stringify(ok)))).toEqual(ok);
    const parsed = (indicator: unknown) => parseChartDoc(withInd(indicator))?.panes[0].layers[0].indicator;
    expect(parsed({ id: 'attackDefense' })).toEqual({ id: 'attackDefense' });
    // 未定义的键、越界、类型错、坏序列 id:只丢那一项,其余照留;全丢光就不带 inputs
    expect(parsed({ id: 'attackDefense', inputs: { foo: 1, swing: 0.2 } })).toEqual({
      id: 'attackDefense',
      inputs: { swing: 0.2 },
    });
    expect(parsed({ id: 'attackDefense', inputs: { ma: 1 } })).toEqual({ id: 'attackDefense' });
    expect(parsed({ id: 'attackDefense', inputs: { ma: '30' } })).toEqual({ id: 'attackDefense' });
    expect(parsed({ id: 'attackDefense', inputs: { off: 'a|b' } })).toEqual({ id: 'attackDefense' });
    expect(parsed({ id: 'attackDefense', inputs: {} })).toEqual({ id: 'attackDefense' });
    // 原型链上的键不算定义过;没有参数 schema 的指标,inputs 整个丢掉
    expect(parsed({ id: 'attackDefense', inputs: { toString: 1 } })).toEqual({ id: 'attackDefense' });
    expect(parsed({ id: 'ema', inputs: { ma: 30 } })).toEqual({ id: 'ema' });
    // inputs 不是对象 = 这份 JSON 不是编辑器写的,整张拒收(同 periods 写错)
    expect(parseChartDoc(withInd({ id: 'attackDefense', inputs: 3 }))).toBeNull();
  });
```

- [ ] **Step 2: 跑测试确认失败**

Run: `bun test src/web/views/chartDoc/chartDoc.test.ts`
Expected: FAIL —— `attackDefense` 不在 `INDICATOR_IDS` 里被拒(`ok` 往返得到 null)。

- [ ] **Step 3: 改 `chartDoc.ts`**

import 改成：

```ts
import {
  INDICATORS,
  isNumberInput,
  type IndicatorId,
  type InputSpec,
  type InputValue,
} from '../../chart/indicatorDefs';
```

(文件里如还有别处用 `INDICATOR_IDS`，保留它的 import；当前只有 `isIndicator` 一处，改完后应已不用。)

`Indicator` 类型换成：

```ts
/**
 * 指标:本图层画的不是 series 本身,而是对它算的指标(计算见 chart/indicatorDefs)。
 * 同 TradingView 布局里的指标实例:只存 id + 参数,不存代码、不存算出来的数。
 * periods 只给 EMA / RSI(缺省用默认那组);inputs 只存改过的参数(按指标的 schema 校验)
 */
export type Indicator = { id: IndicatorId; periods?: number[]; inputs?: Record<string, InputValue> };
```

`isIndicator` 换成(这里只拦结构：inputs 必须是对象；逐项合不合 schema 由规范化时的 `validInputs` 处理，不合的丢掉)：

```ts
// 周期:1~1000 的整数,1~10 个、不重复(重复会展开出同 id 的两条子线);布林带 / MACD 参数固定,不收 periods。
// 参数:这里只要求是对象;逐项不合 schema 的在 canonicalLayer 里丢掉回默认(同留白 / 坏画线,不整张拒收)
function isIndicator(x: unknown): x is Indicator {
  if (!isObj(x) || typeof x.id !== 'string' || !Object.hasOwn(INDICATORS, x.id)) return false;
  const def = INDICATORS[x.id as IndicatorId];

  return (x.periods === undefined || isPeriods(def.periods, x.periods)) && (x.inputs === undefined || isObj(x.inputs));
}

function isPeriods(defaults: number[] | undefined, x: unknown): boolean {
  return (
    !!defaults &&
    Array.isArray(x) &&
    x.length > 0 &&
    x.length <= 10 &&
    x.every((n) => isInt(n, 1, 1000)) &&
    new Set(x).size === x.length
  );
}

/**
 * 参数逐项过 schema:未定义的键(Object.hasOwn,原型链上的 toString 之类不算)、越界 / 类型错的值、坏序列 id 丢掉回默认;
 * 全丢光返回 undefined(不带 inputs 字段)。以后收窄参数范围,旧存档照样能开
 */
function validInputs(id: IndicatorId, x: Record<string, unknown>): Record<string, InputValue> | undefined {
  const spec: Record<string, InputSpec> = INDICATORS[id].inputs ?? {};
  const kept = Object.entries(x).filter(
    ([k, v]) => Object.hasOwn(spec, k) && (spec[k].kind === 'series' ? isSeriesId(v) : isNumberInput(spec[k], v)),
  );

  return kept.length ? (Object.fromEntries(kept) as Record<string, InputValue>) : undefined;
}
```

(`setIndicatorPeriods` 不动:现有指标没有一个同时带周期和参数,攻防没有周期、校验也不收 periods。等出现两者都有的指标再让它保留 `inputs`。)

`canonicalLayer` 里 `indicator` 那段(`...(l.indicator ? { indicator: { id: …, ...(periods) } } : {})`)换成：

```ts
    ...(l.indicator
      ? {
          indicator: {
            id: l.indicator.id,
            ...(l.indicator.periods && { periods: [...l.indicator.periods] }),
            ...withInputs(l.indicator),
          },
        }
      : {}),
```

`validInputs` 之后加：

```ts
/** 规范化后的 inputs 字段:有合法的才带 */
function withInputs(ind: Indicator): { inputs?: Record<string, InputValue> } {
  const inputs = ind.inputs && validInputs(ind.id, ind.inputs);
  return inputs ? { inputs } : {};
}
```

(`parseChartDoc` 先校验、再对每个图层过 `canonicalLayer`，所以丢参数发生在载入时；编辑器里改出来的文档也走 `canonicalLayer`。)

- [ ] **Step 4: 跑测试确认通过**

Run: `bun test src/web/views/chartDoc/chartDoc.test.ts`
Expected: PASS(含原有的 `kdj` 被拒、`bb` 带 periods 被拒等用例)。`isNumberInput` 若因 Task 1 的 import 没进来报未定义，确认 import 列表里有它；`InputSpec` 只在 `validInputs` 的类型注解里用到。

- [ ] **Step 5: 检查点**

Run: `bun run typecheck`
Expected: PASS。若 `LayerCard.tsx` 因 `IndicatorId` 多了一项报错(如某处按 id 穷举)，按「攻防没有可编辑周期 / 参数面板」处理：走和布林带 / MACD 一样的分支。

---

### Task 3: 取数与展开 —— 序列参数请求、固定日线、类别子线

**Files:**
- Modify: `src/web/views/chartDoc/layerPoints.ts`
- Test: `src/web/views/chartDoc/layerPoints.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `INDICATORS[id].timeframe`、`seriesInputs`、`inputsOf`、`PlotSpec.classes` / `strip`
- Produces:
  - `layerRequests(l: Layer, sevenDay?: boolean): SeriesRequest[]`(自己那条 + 序列参数各一条)
  - `classPlotId(l: Layer, p: PlotSpec, k: number): string` → `` `${l.id}#${p.key}:${k}` ``
  - `isClassPlotId(id: string): boolean`
  - 展开后类别子线：`render: { kind: 'background', opacity, strip? }`、`color` / `title` 取类别的
  - `computeLayerData` 给类别子线的点：值 1 / 0(该类 / 别类)，**只在日线有**；固定日线指标的线类 plot 在周 / 月线按每期最后一天取值

- [ ] **Step 1: 写失败的测试**

`layerPoints.test.ts` 的 import 改成：

```ts
import { aggregate, aggregateBars, isWeekend } from '../../chart/core';
import {
  allSevenDay,
  positiveScale,
  computeLayerData,
  expandIndicators,
  layerMarks,
  layerRequest,
  layerRequests,
  type LayerData,
} from './layerPoints';
```

追加：

```ts
describe('攻防指标(序列参数 + 固定日线 + 类别背景)', () => {
  const ad = pane([{ series: 'XLP', indicator: { id: 'attackDefense' } }]);
  const doc: ChartDoc = { v: 1, panes: [ad] };
  const l = ad.layers[0];
  const days = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10)).filter(
    (d) => !isWeekend(d),
  );
  const xlp = days.map((time, i) => ({ time, value: 80 + 12 * Math.sin(i / 6) }));
  const qqq = days.map((time) => ({ time, value: 500 }));
  const [srcReq, offReq] = layerRequests(l);
  const points = { [requestKey(srcReq)]: xlp, [requestKey(offReq)]: qqq };

  test('请求:源线 + 进攻腿各一条,都取日线、同平移', () => {
    expect(layerRequests(l)).toEqual([
      { series: 'XLP', shift: 0, daily: true },
      { series: 'qqq', shift: 0, daily: true },
    ]);
    const shifted = { ...l, shift: 5, indicator: { id: 'attackDefense' as const, inputs: { off: 'SPY' } } };
    expect(layerRequests(shifted)[1]).toEqual({ series: 'SPY', shift: 5, daily: true });
    // 普通图层照旧只有一条
    expect(layerRequests({ ...l, indicator: undefined })).toEqual([layerRequest({ ...l, indicator: undefined })]);
  });

  test('展开:两条线 + 背景按类拆成 0/1 子线(细带在前、压在慢线背景上面)', () => {
    const view = expandIndicators(doc).panes[0].layers;
    expect(view.map((x) => x.id)).toEqual([
      'l1#ratio',
      'l1#ma',
      'l1#fast:0',
      'l1#fast:1',
      'l1#slow:0',
      'l1#slow:1',
      'l1#slow:2',
      'l1#slow:3',
    ]);
    expect(view[2].render).toEqual({ kind: 'background', opacity: 0.9, strip: true });
    expect(view[4].render).toEqual({ kind: 'background', opacity: 0.35 });
  });

  test('日线:类别子线是 0/1、同一天只有一类亮;周 / 月线:背景为空,线 = 日线结果按期取最后一天', () => {
    const daily = computeLayerData(doc, points, '1D');
    expect(daily['l1#ratio'].display).toHaveLength(days.length);
    const lit = (id: string) => daily[id].display.filter((p) => p.value === 1).map((p) => p.time);
    const slow = ['l1#slow:0', 'l1#slow:1', 'l1#slow:2', 'l1#slow:3'].flatMap(lit);
    expect(slow.length).toBeGreaterThan(0);
    expect(new Set(slow).size).toBe(slow.length);

    // 逐点比整条:日期键是周 / 月键、值是该期最后一天的(均线也是日线 20 日均线取末值,不是 20 周均线)
    (['1W', '1M'] as const).forEach((iv) => {
      const agg = computeLayerData(doc, points, iv);
      expect(agg['l1#slow:0'].display).toEqual([]);
      expect(agg['l1#fast:0'].display).toEqual([]);
      expect(agg['l1#ratio'].display).toEqual(aggregate(daily['l1#ratio'].display, iv));
      expect(agg['l1#ma'].display).toEqual(aggregate(daily['l1#ma'].display, iv));
      expect(agg['l1#ma'].display.length).toBeGreaterThan(1);
    });
  });

  test('同一份数据重算两次,子线拿到同一个数组(渲染层按引用判断,不白灌)', () => {
    const a = computeLayerData(doc, points, '1W');
    const b = computeLayerData({ ...doc }, points, '1W');
    expect(b['l1#ratio'].display).toBe(a['l1#ratio'].display);
    const c = computeLayerData(doc, points, '1D');
    const d = computeLayerData({ ...doc }, points, '1D');
    expect(d['l1#slow:0'].display).toBe(c['l1#slow:0'].display);
  });

  test('positiveScale:类别子线的 0 不挡对数轴;图层 id 自带冒号时普通子线照查', () => {
    const d = {
      'l1#ratio': { display: [{ time: '2026-01-05', value: 0.2 }] },
      'l1#slow:0': { display: [{ time: '2026-01-05', value: 0 }] },
    };
    expect(positiveScale(ad, 'right', d)).toBe(true);
    // parseChartDoc 允许图层 id 带冒号(手写 / 导入的 JSON):只看最后一个 # 之后,l:1#hist 不是类别子线
    const colon = pane([{ id: 'l:1', series: 'SPY', indicator: { id: 'macd' } }]);
    const neg = { 'l:1#hist': { display: [{ time: '2026-01-05', value: -3 }] } };
    expect(positiveScale(colon, 'right', neg)).toBe(false);
  });

  test('allSevenDay:序列参数也算进来', () => {
    const btc = pane([{ series: 'btc', indicator: { id: 'attackDefense', inputs: { off: 'btc' } } }]);
    expect(allSevenDay({ v: 1, panes: [btc] })).toBe(true);
    const mixed = pane([{ series: 'btc', indicator: { id: 'attackDefense' } }]);
    expect(allSevenDay({ v: 1, panes: [mixed] })).toBe(false);
  });
});
```

(`describe` 若未从 `bun:test` 导入，补进第一行 import。)

- [ ] **Step 2: 跑测试确认失败**

Run: `bun test src/web/views/chartDoc/layerPoints.test.ts`
Expected: FAIL —— `layerRequests` 未导出。

- [ ] **Step 3: 改 `layerPoints.ts` —— import、id 工具、展开**

import 改成：

```ts
import { aggregate, aggregateMax, aggregateSum, isWeekend, type Bar, type LinePoint } from '../../chart/core';
import { INDICATORS, inputsOf, periodsOf, seriesInputs, type PlotPoint, type PlotSpec } from '../../chart/indicatorDefs';
import { requestKey, type SeriesRequest } from './useSeriesData';
```

(其余 import 不动；原来单独的 `import { requestKey } from './useSeriesData'` 合并进上面这行。)

`plotId` 之后加：

```ts
/** 背景类 plot 按类拆出的 0/1 子线:id = 图层 id#样名:类别下标(':' 只出现在这种子线上,见 isClassPlotId) */
export function classPlotId(l: Layer, p: PlotSpec, k: number): string {
  return `${plotId(l, p)}:${k}`;
}

/**
 * 类别子线(值是 0/1 标志,不是读数:不进图例读数、不挡对数轴)。只看最后一个 # 之后的「样名:下标」:
 * parseChartDoc 允许图层 id 自带冒号(如 l:1),它的普通子线 l:1#hist 不能被认成类别子线
 */
export function isClassPlotId(id: string): boolean {
  const hash = id.lastIndexOf('#');
  return hash >= 0 && id.slice(hash + 1).includes(':');
}
```

`expandLayer` 换成：

```ts
function expandLayer(l: Layer, sevenDay: boolean): Layer[] {
  if (!l.indicator) return [l];
  const hidden = l.hidden && { hidden: true as const };

  return plotsOf(l, sevenDay).flatMap((p): Layer[] =>
    p.classes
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
        ],
  );
}
```

- [ ] **Step 4: 改 `layerPoints.ts` —— 指标计算缓存带上序列参数**

`computed` 与 `indicatorPoints` 换成：

```ts
// 指标结果按「源序列的点 × 指标签名」缓存:同一条现货上同时有 EMA 和布林带(期权页就是)各存各的,
// 切眼睛、改色时不重算、子线不重灌。有序列参数的(攻防)另要那几条输入的数组也没变才算命中
// 按 K 线算的(成交量)按 K 线数组缓存
type Computed = { extras: LinePoint[][]; out: PlotPoint[][] };
const computed = new WeakMap<LinePoint[] | Bar[], Map<string, Computed>>();
function indicatorPoints(
  l: Layer,
  pts: LinePoint[],
  bars: Bar[],
  daily: boolean,
  sevenDay: boolean,
  series: Record<string, LinePoint[]>,
): PlotPoint[][] {
  const { id, periods, inputs } = l.indicator!;
  const def = INDICATORS[id];
  const input = 'fromBars' in def ? bars : pts;
  const sig = JSON.stringify([id, periods, inputs, sevenDay, daily]);
  const extras = Object.values(series);
  const bySig = computed.get(input) ?? new Map<string, Computed>();
  computed.set(input, bySig);
  const hit = bySig.get(sig);
  if (hit && hit.extras.length === extras.length && hit.extras.every((e, i) => e === extras[i])) return hit.out;

  const out =
    'fromBars' in def
      ? def.fromBars(bars)
      : def.compute(pts, periodsOf(id, periods, sevenDay), {
          daily,
          autoYear: sevenDay && !periods,
          inputs: inputsOf(id, inputs),
          series,
        });
  bySig.set(sig, { extras, out });
  return out;
}
```

在 `periodSum` 之后加两个缓存函数：

```ts
// 固定日线指标的线在周 / 月线取每期最后一天,结果按「日线数组 + 周期」缓存(理由同 clipFrom)
const lastOfPeriod = new WeakMap<LinePoint[], { interval: Interval; out: LinePoint[] }>();
function periodLast(pts: LinePoint[], interval: Interval): LinePoint[] {
  const hit = lastOfPeriod.get(pts);
  if (hit?.interval === interval) return hit.out;

  const out = aggregate(pts, interval);
  lastOfPeriod.set(pts, { interval, out });
  return out;
}

// 类别 plot 拆成第 k 类的 0/1 点,按「类别点数组 + k」缓存(理由同 clipFrom)
const flagged = new WeakMap<LinePoint[], Map<number, LinePoint[]>>();
function classFlags(pts: LinePoint[], k: number): LinePoint[] {
  const byK = flagged.get(pts) ?? new Map<number, LinePoint[]>();
  flagged.set(pts, byK);
  const hit = byK.get(k);
  if (hit) return hit;

  const out = pts.map((p) => ({ time: p.time, value: p.value === k ? 1 : 0 }));
  byK.set(k, out);
  return out;
}
```

- [ ] **Step 5: 改 `layerPoints.ts` —— 请求**

`allSevenDay` 的 `ids` 换成(序列参数也算)：

```ts
  const ids = doc.panes.flatMap((p) =>
    p.layers.flatMap((l) => [
      l.series,
      ...(l.calc ? [l.calc.series] : []),
      ...(l.indicator ? seriesInputs(l.indicator.id, l.indicator.inputs).map(([, s]) => s) : []),
    ]),
  );
```

`layerRequest` 之前加：

```ts
/** 固定在日线上算的指标(见 indicatorDefs 的 timeframe):源线和序列参数都取不聚合的日线 */
function dailyIndicator(l: Layer): boolean {
  return !!l.indicator && INDICATORS[l.indicator.id].timeframe === 'D';
}
```

`layerRequest` 里 `daily` 那行换成：

```ts
    // 标记图层、成交量柱取不聚合的日线,自己按周期处理(取最大 / 求和),默认的「取每期最后一天」对它们不对;
    // 固定日线的指标也取日线,算完再按周期取(见 computeLayerData)
    ...((isMarkLayer(l) || drawnKind(l) === 'volume' || dailyIndicator(l)) && { daily: true as const }),
```

`layerRequest` 之后加：

```ts
/** 指标的序列参数各要一条请求:跟源线同平移、同日线口径(按参数名排,和 ctx.series 对得上) */
function inputRequests(l: Layer, sevenDay: boolean): [string, SeriesRequest][] {
  if (!l.indicator) return [];

  return seriesInputs(l.indicator.id, l.indicator.inputs).map(([k, series]) => [
    k,
    {
      series,
      shift: l.shift ?? 0,
      ...(dailyIndicator(l) && { daily: true as const }),
      ...(sevenDay && { weekends: true as const }),
    },
  ]);
}

/** 一个图层的全部取数请求:自己那条 + 指标的序列参数(取数方发请求、报缺数都按这个) */
export function layerRequests(l: Layer, sevenDay = false): SeriesRequest[] {
  return [layerRequest(l, sevenDay), ...inputRequests(l, sevenDay).map(([, r]) => r)];
}
```

- [ ] **Step 6: 改 `layerPoints.ts` —— `computeLayerData` 的 `plotData`**

`plotData` 换成：

```ts
  // 指标图层:源序列的点照给(图例取不到子线时兜底),每条子线另给一份算好的点。
  // 固定日线的:按日线算,线在周 / 月线取每期最后一天;背景(类别子线)同普通背景图层,只在日线画
  const plotData = (l: Layer) => {
    const tfDaily = dailyIndicator(l);
    const series = Object.fromEntries(
      inputRequests(l, sevenDay).map(([k, r]) => [k, points[requestKey(r)] ?? EMPTY]),
    );
    const out = indicatorPoints(l, raw(l), layerBars(l), tfDaily || interval === '1D', sevenDay, series);

    return plotsOf(l, sevenDay).flatMap((p, i) => {
      const pts = out[i] ?? EMPTY;
      if (p.classes)
        return p.classes.map((_, k) => [classPlotId(l, p, k), { display: interval === '1D' ? classFlags(pts, k) : EMPTY }] as const);
      return [[plotId(l, p), { display: tfDaily ? periodLast(pts, interval) : pts }] as const];
    });
  };
```

- [ ] **Step 7: 改 `positiveScale`，类别子线不算**

`values` 换成：

```ts
  const values = (l: Layer) =>
    l.indicator
      ? Object.entries(data).flatMap(([id, d]) => (id.startsWith(`${l.id}#`) && !isClassPlotId(id) ? d.display : []))
      : (data[l.id]?.display ?? []);
```

- [ ] **Step 8: 跑测试确认通过**

Run: `bun test src/web/views/chartDoc/layerPoints.test.ts src/web/chart/indicatorDefs.test.ts src/web/views/chartDoc/chartDoc.test.ts`
Expected: PASS。

- [ ] **Step 9: 检查点**

Run: `bun run typecheck`
Expected: PASS(`layerRequest` 的旧调用方还在用单数版本，类型照样过；Task 4 换掉)。

---

### Task 4: 接到画图上 —— 取数调用方、背景渲染、图例

**Files:**
- Modify: `src/web/views/chartDoc/DocChart.tsx:8,52,72,74`
- Modify: `src/web/pages/editor/RenderPage.tsx:10,84`
- Modify: `src/web/pages/editor/ChartEditorPage.tsx:59`(及其 import)
- Modify: `src/web/views/chartDoc/useDocChart.ts:578-604`(背景色带 effect)
- Modify: `src/web/views/chartDoc/Legend.tsx`(`IndicatorRow`)

**Interfaces:**
- Consumes: Task 3 的 `layerRequests`、`isClassPlotId`；`PlotSpec.classes`

- [ ] **Step 1: 三个取数调用方换成 `layerRequests`**

`DocChart.tsx`：import 里 `layerRequest` 换成 `layerRequests`，然后：

```ts
  const requests = layers.flatMap((l) => layerRequests(l, sevenDay));
```

下面两处按下标对图层的写法(指标多了请求后下标对不上了)换成按图层查：

```ts
  // 一个图层可能有好几条请求(指标的序列参数),任一条命中就算这层
  const hitBy = (keys: string[]) => (l: Layer) => layerRequests(l, sevenDay).some((r) => keys.includes(requestKey(r)));
  // 源这次没拉到、服务端拿上一份顶上的:线照画,但要说明不是最新
  const staleNames = namesOf(layers.filter(hitBy(stale)));
  // 缺数的也按图例名报(missing 是注册表名,与图例、上一条提示对不上)
  const missingNames = namesOf(layers.filter(hitBy(missingKeys)));
```

`RenderPage.tsx`：

```ts
  const requests = doc.panes.flatMap((p) => p.layers.flatMap((l) => layerRequests(l, sevenDay)));
```

`ChartEditorPage.tsx`：

```ts
  const requests = [...seriesLayers.flatMap((l) => layerRequests(l, sevenDay)), ...pairRequests(resolvePair(doc, pair))];
```

两处 import 同步把 `layerRequest` 换成 `layerRequests`(若文件别处还用单数版本就两个都留)。

- [ ] **Step 2: 背景色带 effect 读展开后的文档**

`useDocChart.ts` 背景色带那个 effect(注释「背景色带的色块:挂在背景层的 series 上…」)里：

```ts
    const wanted = view.panes.flatMap((p) => p.layers).filter((l) => drawnKind(l) === 'background');
```

依赖数组 `[doc, data]` 改成 `[view, data]`。注释补一句：

```ts
  // 读展开后的文档:指标的背景类 plot(攻防慢线 / 快线)展开成类别子线后才是背景层(见 layerPoints 的 expandLayer)
```

(`view` 由 `expandIndicators` 按文档对象缓存，文档不变就是同一个对象，不会多跑。)

- [ ] **Step 3: 图例指标行不列类别子线的读数**

`Legend.tsx` 的 `IndicatorRow` 里 `{plots.map((p) => {` 换成：

```tsx
      {plots
        .filter((p) => !p.classes)
        .map((p) => {
```

并把对应的收尾 `})}` 缩进对齐(Biome format 会处理)。类别子线是 0/1 标志、读数没意义；读法写在格子 ⓘ 里(同现有标记图层)。

- [ ] **Step 4: 跑全量检查**

Run: `bun run check`
Expected: PASS(typecheck、全部测试、Biome 无 warning)。

---

### Task 5: 攻防 tab 改用指标 + 对账

**Files:**
- Modify: `src/web/pages/featured/attackDefense.ts`
- Create(临时，不进仓库): 会话 scratchpad 里的 `ad-parity.ts`

**Interfaces:**
- Consumes: Task 1 的 `attackDefense` 指标；Task 3 / 4 的取数与渲染

- [ ] **Step 1: 下格 8 层换成 1 个指标图层**

`attackDefense.ts` 下格(`id: 'p2'`)的 `layers` 换成：

```ts
      // 一个指标出比值、均线、快线细带、慢线背景四样(定义与配色见 chart/indicatorDefs 的 attackDefense)。
      // 源线 = 防守腿 XLP,进攻腿是参数(缺省 qqq);服务端那 8 条攻防序列仍照发(见 docs/pine-like-indicators.md §5),这里不再读
      layers: [
        {
          id: 'l3',
          series: 'XLP',
          scale: 'right',
          color: '#78716c',
          title: 'XLP/QQQ',
          indicator: { id: 'attackDefense' },
        },
      ],
```

文件头注释第 2 行改成：

```ts
// 上格序列由服务端算好(shared/calc/rotationPhase);下格是一个指标图层(chart/indicatorDefs 的 attackDefense)。与图表编辑器同一格式。
```

删掉不再用的：`DEFENSE`、`OFFENSE`、`CONFIRMED`、`PENDING` 四个常量和它们上面的注释，以及 `SIGNED_DOWN` / `SIGNED_UP` 的 import(`STRIP` 与 `band()` 上格的轮动阶段还在用，保留)。`FAST_BAND` / `FAST_MA` / `SWING_PCT` 仍被 desc 引用，保留。

- [ ] **Step 2: 跑全量检查**

Run: `bun run check`
Expected: PASS(`views/regime/docs.test.ts` 会校验这份 ChartDoc 往返与序列都在注册表里)。

- [ ] **Step 3: 写对账脚本(服务端 8 条序列 vs 新指标)**

dev server 要开着(`bun run dev`,端口见 `.env` 的 `API_PORT`,缺省 3000)。**在美股休市时跑**(JST 06:00~23:30 之外是美股盘中):
盘中两边的最后一根都是盘中价,ZigZag 多一个点就可能确认拐点、改写此前整段分类,不是只差最后一两天。
脚本先把前端的两条输入截到服务端那份的最后一天再算,两边用同样的数据比整条;缺日期也算不一致,有差异退出码非 0。
在会话 scratchpad 建 `ad-parity.ts`(scratchpad 不进 lint;用绝对路径 import 仓库文件):

```ts
// 用法: bun <scratchpad>/ad-parity.ts <仓库根> [端口]
const [repo, port = '3000'] = process.argv.slice(2);
const { INDICATORS, inputsOf } = await import(`${repo}/src/web/chart/indicatorDefs.ts`);
const base = `http://localhost:${port}`;

type Row = { date: string; value: number };
type Pt = { time: string; value: number };
const regime = (await (await fetch(`${base}/api/regime`)).json()) as { series: Record<string, Row[] | undefined> };
const yahoo = async (sym: string): Promise<Pt[]> =>
  ((await (await fetch(`${base}/api/yahoo/history/${sym}`)).json()) as { points: { date: string; close: number }[] }).points.map(
    (p) => ({ time: p.date, value: p.close }),
  );

const ref = (key: string): Row[] => {
  const rows = regime.series[key];
  if (!rows?.length) throw new Error(`服务端没有 ${key}`);
  return rows;
};
// 截止日 = 服务端那份的最后一天;前端两条输入先截到这天再算(同一份数据,ZigZag 的末段才可比)
const cutoff = ref('xlpQqq').at(-1)!.date;
const upTo = (p: Pt[]) => p.filter((x) => x.time <= cutoff);
const [xlp, qqq] = (await Promise.all([yahoo('XLP'), yahoo('QQQ')])).map(upTo);
if (xlp.at(-1)?.time !== cutoff || qqq.at(-1)?.time !== cutoff) throw new Error(`前端输入不到 ${cutoff},两边数据不同,先别比`);

const [ratio, ma, fast, slow] = INDICATORS.attackDefense.compute(xlp, [], {
  daily: true,
  autoYear: false,
  inputs: inputsOf('attackDefense'),
  series: { off: qqq },
}) as Pt[][];

const failures: string[] = [];
// 线:两边日期集合要一样,每天差 ≤1e-12;任一边空、缺日期、非有限值都算不一致
const diffLine = (name: string, mine: Pt[], key: string) => {
  const a = new Map(mine.map((p) => [p.time, p.value]));
  const b = new Map(ref(key).map((r) => [r.date, r.value]));
  const dates = [...new Set([...a.keys(), ...b.keys()])];
  const bad = dates.filter((d) => {
    const x = a.get(d);
    const y = b.get(d);
    return x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x - y) > 1e-12;
  });
  if (!a.size || bad.length) failures.push(`${name}: 前端 ${a.size} 天 / 服务端 ${b.size} 天,不一致 ${bad.length} 天,首个 ${bad.toSorted()[0]}`);
  else console.log(`${name}: ${a.size} 天逐点相同`);
};
// 类别:服务端是每天 0/1,前端是类别下标;比「亮的日子」集合(某一类本来就可能一天都没有,如待定段为空,所以不要求非空)
const diffClass = (name: string, mine: Pt[], k: number, key: string) => {
  const on = new Set(ref(key).filter((r) => r.value === 1).map((r) => r.date));
  const mineOn = new Set(mine.filter((p) => p.value === k).map((p) => p.time));
  const bad = [...new Set([...on, ...mineOn])].filter((d) => on.has(d) !== mineOn.has(d));
  if (bad.length) failures.push(`${name}: 前端 ${mineOn.size} 天 / 服务端 ${on.size} 天,不一致 ${bad.length} 天,首个 ${bad.toSorted()[0]}`);
  else console.log(`${name}: ${on.size} 天逐日相同`);
};

diffLine('比值', ratio, 'xlpQqq');
diffLine('均线', ma, 'xlpQqqMa20');
diffClass('快线防守', fast, 0, 'adFastDefense');
diffClass('快线进攻', fast, 1, 'adFastOffense');
diffClass('慢线防守', slow, 0, 'adZigDefense');
diffClass('慢线进攻', slow, 1, 'adZigOffense');
diffClass('慢线防守待定', slow, 2, 'adZigDefensePending');
diffClass('慢线进攻待定', slow, 3, 'adZigOffensePending');
// 两类背景合起来不能是空的:防止服务端 / 前端都没算出东西时「空集合 = 空集合」蒙混过关
if (![0, 1].some((k) => slow.some((p) => p.value === k))) failures.push('慢线一天都没亮,数据不对');

console.log(failures.length ? `\n不一致:\n${failures.join('\n')}` : '\n全部一致');
process.exit(failures.length ? 1 : 0);
```

- [ ] **Step 4: 跑对账**

Run: `bun <scratchpad>/ad-parity.ts "$PWD"`
Expected: 8 行「逐点相同 / 逐日相同」,最后「全部一致」,退出码 0。
抛「前端输入不到截止日」= 两边 Yahoo 数据不同步(服务端缓存 1h),等缓存过期或重启服务再跑。其它任何不一致都停下来查,别放过
(常见原因:前端 Yahoo 与服务端 `live/market` 的收盘口径、周末过滤、起始日)。

- [ ] **Step 5: 浏览器实测(AGENTS 流程:check 过后先实测)**

打开 `http://localhost:5173/#/` 下「特色指标 › 攻防」，逐项看：
1. 下格：比值灰线、均线橙线、红绿慢线背景(已确认深 / 待定浅)、底部快线细带，与改动前截图一致(改前先截一张)；
2. 图例：下格只一行「XLP/QQQ · 比值 … 均线 …」，没有「防守 1」这类 0/1 读数；ⓘ 说明还在；
3. 切周线：背景和细带消失，比值 / 均线还在、取每周最后一天；
4. 眼睛按钮隐藏整个指标：线和背景一起消失；
5. 右下角「在编辑器中打开」：编辑器里画得一样，图层卡片显示「攻防」，不报错；
6. 上格(QQQ 蜡烛 + 轮动阶段标注)不受影响。

---

### Task 6: 收尾

**Files:**
- Modify: `docs/pine-like-indicators.md`
- Modify: `ROADMAP.md`

- [ ] **Step 1: 设计文档记进度**

`docs/pine-like-indicators.md` 的 §7 状态行改成「✅ 第一版完成(日期)」，并写一句：对账 8 条逐点相同；剩下的(删服务端 8 条序列、输出可引用、参数面板、旧指标迁移、轮动阶段)见 §5。

- [ ] **Step 2: ROADMAP 记进度**

`ROADMAP.md` L2-3 那条里「**这是过渡方案（2026-11-18 用户定）**…」段末尾加一句：

```markdown
2026-12-xx：攻防下格已改成一个指标图层（`chart/indicatorDefs` 的 `attackDefense`，见 [`docs/pine-like-indicators.md`](docs/pine-like-indicators.md)）；服务端 8 条序列暂留，等「输出可引用」定了再删。
```

- [ ] **Step 3: 全量检查 + review**

Run: `bun run check`
Expected: PASS。然后按记忆里的流程跑 code-review-diff，逐条核对后再交给用户；**不 commit**，等用户发话。

---

## 自查

- 设计文档 §3.1 四条：①输出可引用 —— 第一版不做(§5 第 1 项，Global Constraints 已写明)；②参数 schema 含序列 —— Task 1 / 2 / 3；③类别 + 调色板 —— Task 1(定义)/ Task 3(展开)，用户改色不做；④重绘声明 + 通用无前视测试 —— Task 1。§3.2 第 1 条固定日线 —— Task 1 / 3。
- 名字前后一致：`layerRequests` / `inputRequests` / `dailyIndicator` / `classPlotId` / `isClassPlotId` / `inputsOf` / `seriesInputs` / `isNumberInput` / `periodLast` / `classFlags`。
- 已知改变：攻防下格的背景不能再和比值线分开显隐(整个指标一个眼睛按钮)，图例从 8 行变 1 行 —— 这正是 ROADMAP 要的「图例一行」。
- Codex 只读 review(2026-12-02)7 条已核实并改进方案:对账脚本缺值被当相同、末日截断挡不住 ZigZag 改写历史(改为先截输入)、
  注册表是小写 `btc`、测试顶层箭头函数违反 `function-declaration` 插件、`isClassPlotId` 误认带冒号的图层 id、
  非法参数改为逐项丢掉回默认(原方案整张拒收,与设计文档相反)、周 / 月线测试改为整条比 `aggregate` 结果。
