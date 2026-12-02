// 内置指标表(同 TradingView 的内置指标:脚本 = 这里的一行,ChartDoc 里只存 id + 参数,计算不进 JSON)。
// 输入是一条序列画在图上的点(当收盘价用),所以对任何线都能算;按图上的点算 = 周线就用周 K 算(同 TradingView)。
// 口径照旧:ema / bollinger / macd / rsi 已与 moomoo 逐位对账(见 ./indicators)。
// 例外:成交量(volume)的输入是 K 线(要成交量和涨跌),只对带成交量的 K 线序列能加(见 chartDoc 的 canAddIndicator)。
import { FAST_BAND, FAST_MA, fastRegime, ratioSeries, SWING_PCT } from '../../shared/calc/attackDefense';
import { zigzagRegimes } from '../../shared/calc/zigzag';
import { needsLogScale, type Bar, type LinePoint } from './core';
import { SIGNED_DOWN, SIGNED_UP, volumeColor } from './palette';
import { bollinger, ema, macd, rsi } from './indicators';

export type IndicatorId = 'ema' | 'bb' | 'macd' | 'rsi' | 'volume' | 'attackDefense';
/**
 * 编辑器「加指标」菜单列的(JSON 校验认 INDICATORS 的全部键)。攻防不进:快线按均线 ×(1 ± 带宽)判、ZigZag 按百分比反转,
 * 都要比值为正;对穿 0 的线(VRP、利差)加会出假信号。只在固定面板用,「在编辑器中打开」后照样能改参数
 */
export const INDICATOR_IDS: readonly IndicatorId[] = ['ema', 'bb', 'macd', 'rsi', 'volume'];

/**
 * 参数(同 Pine 的 input.*):number 带范围;series = 另一条注册表序列(同 input.source / input.symbol),
 * 指标除了源线还要读的腿(攻防的进攻腿);periods = 一组周期(EMA / RSI 一层画好几条,每条一个周期)。
 * ChartDoc 只存改过的值,parseChartDoc 按这里校验
 */
export type InputSpec =
  | { kind: 'number'; title: string; default: number; min: number; max: number; int?: true }
  | { kind: 'series'; title: string; default: string }
  | { kind: 'periods'; title: string; default: number[] };
export type InputValue = number | string | number[];
export type Inputs = Record<string, InputValue>;

/** 背景类 plot 的一类(同 Pine bgcolor 在几个常量色之间选色):点值 = 这一类在 classes 里的下标 */
export type PlotClass = { title: string; color: string; opacity: number };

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
  /** 线宽(px,同 Pine plot 的 linewidth);缺省 1:指标叠在主线上,细线压得住 */
  linewidth?: number;
  /** 右轴出最新值标签(同 Pine plot 的 display.price_scale);缺省不出:EMA 一组十来个标签会把现货价签埋掉 */
  priceLabel?: true;
  /** 会改写历史(同 Pine「画回过去」):截到某天算出的那天值,可能和用全段算的不同。报警不能挂在这种输出上 */
  repaints?: true;
};

export type IndicatorCtx = {
  /** 当前是日线 */
  daily: boolean;
  /** 365 年线是默认那组自动带上的(7×24 资产、没自定义周期):这种只在日线上画(周线 365 根 ≈ 7 年,没意义);
   *  用户自己写了 365 就照画 */
  autoYear: boolean;
  /** 序列参数取到的点,键 = inputs 里 kind: 'series' 的参数名(和源线同周期、同平移) */
  series: Record<string, LinePoint[]>;
};

/** 带颜色的点(成交量柱按涨跌逐根上色) */
export type PlotPoint = LinePoint & { color?: string };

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
type BarsDef = Base & {
  /** 输入是 K 线(要开收和成交量)而不是一条线;周 / 月线是聚合好的 K 线(量已按期求和) */
  fromBars: (bars: Bar[]) => PlotPoint[][];
};

// 周期与配色照用户常用行情 App(moomoo):5 橙、20 蓝、50 红、144 粉、169 紫、200 黄、365 绿
const EMA_COLORS: Record<number, string> = {
  5: '#d89050',
  20: '#3a72ce',
  50: '#bd445b',
  144: '#d77084',
  169: '#6a37a7',
  200: '#e9c444',
  365: '#2cc290',
};
const YEAR_EMA = 365;
// 没在上表里的周期(用户自己改的)按顺序取这几色
const EXTRA_COLORS = ['#22d3ee', '#a3e635', '#f472b6', '#fb923c', '#94a3b8'];
const BB_COLOR = '#a1a1aa'; // 2σ 标准带
const BB3_COLOR = '#71717a'; // 3σ 外层(同 moomoo BOLL(20,2,1,3) 的 UPPER3/LOWER3),压暗一档、不填色
const BB_FILL = 'rgba(96, 165, 250, 0.1)'; // 通道底色:淡蓝,压在蜡烛下层
// RSI 配色照 moomoo:6 橙 / 12 蓝 / 24 紫;MACD:DIF 橙 / DEA 蓝
const RSI_COLORS = ['#d89050', '#3a72ce', '#c04fd6'];
// 超卖 / 中轴 / 超买分界(同 TradingView / moomoo 的 RSI 默认水平线)
const RSI_LEVELS = [30, 50, 70];
// 攻防配色(原 pages/featured/attackDefense 的取值):防守绿、进攻红,同全站涨绿跌红;
// 慢线已确认的深一些、末段待定(拐点还没确认,随时可能被改写)浅一些;快线细带用近实色,和背景分得开
const AD_CONFIRMED = 0.35;
const AD_PENDING = 0.15;
const AD_STRIP = 0.9;
const REGIME_CLASS = { defense: 0, offense: 1 } as const;

function closes(pts: LinePoint[]) {
  return pts.map((p) => ({ time: p.time, close: p.value }));
}
function emaColor(n: number, i: number) {
  return EMA_COLORS[n] ?? EXTRA_COLORS[i % EXTRA_COLORS.length];
}
// 参数按 schema 已校验过(parseChartDoc / inputsOf),这里只做类型收窄
function num(inputs: Inputs, k: string): number {
  return Number(inputs[k]);
}
function list(inputs: Inputs, k: string): number[] {
  return inputs[k] as number[];
}

export const INDICATORS: Record<Exclude<IndicatorId, 'volume'>, CloseDef> & Record<'volume', BarsDef> = {
  ema: {
    label: 'EMA',
    title: (i) => `EMA ${list(i, 'periods').join('/')}`,
    place: 'overlay',
    inputs: { periods: { kind: 'periods', title: '周期', default: [5, 20, 50, 144, 169, 200] } },
    plots: (i) =>
      list(i, 'periods').map((n, k) => ({
        key: `ema${n}`,
        title: `EMA${n}`,
        color: emaColor(n, k),
        kind: 'line',
      })),
    compute: (pts, i, { daily, autoYear }) => {
      const c = closes(pts);
      return list(i, 'periods').map((n) => (n === YEAR_EMA && autoYear && !daily ? [] : ema(c, n)));
    },
  },
  // 只画上下轨:中轨 = SMA,与同周期 EMA 几乎重合(20 日差 ~0.3%),和 EMA 同开时是重复的一条线。
  // 两层:内层(标准布林带,填底色)+ 外层;顺序从上到下,图例同序。
  // key 固定为 upper3 / upper / lower / lower3:改倍数不换 key,渲染层不重建、存档里的单独显隐照用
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
      const bars: Bar[] = pts.map((p) => ({
        time: p.time,
        open: p.value,
        high: p.value,
        low: p.value,
        close: p.value,
      }));
      // 跨数量级的(BTC)在 ln(价) 上算,带宽按比例、对数轴上对称:算术口径在抛物线行情里下轨贴 0 / 变负
      // (BTC 周线 3σ 有 90 周 ≤0)。代价:BTC 读数不再对齐 moomoo
      // 只有全是正值才谈得上对数:VRP、skew、利差这类穿 0 的线,needsLogScale 只看正值之比会误判,取对数得 NaN
      const log = bars.every((b) => b.close > 0) && needsLogScale(bars);
      const rows = bollinger(log ? bars.map((b) => ({ ...b, close: Math.log(b.close) })) : bars, num(i, 'length'), 1);
      const toPrice = log ? Math.exp : (v: number) => v;
      // k=1 时 upper − mid 就是 σ,各层按倍数推,一次滚动窗口算完
      // 全正的序列(价格)上 ≤0 的轨道点滤掉:VIX / USO 的下 3σ 在 2018-02、2020-03 会算成负价,进了自动缩放会把价格轴
      // 拉到 0 以下、K 线压扁(同旧期权页);穿 0 的序列(VRP、skew)负值是真的,照留
      const positive = bars.every((b) => b.close > 0);
      const band = (k: number) =>
        rows
          .map((r) => ({ time: r.time, value: toPrice(r.mid + k * (r.upper - r.mid)) }))
          .filter((p) => !positive || p.value > 0);
      return [band(num(i, 'outer')), band(num(i, 'inner')), band(-num(i, 'inner')), band(-num(i, 'outer'))];
    },
  },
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
  // 攻防(XLP / QQQ 比值 + ZigZag 慢线 + 均线滞回快线,算法与参数依据见 shared/calc/attackDefense)。
  // 源线 = 防守腿;进攻腿是序列参数。固定日线算:ZigZag 和 20 日均线在周 K 上重算会变样,周 / 月线只取每期最后一天的比值和均线
  attackDefense: {
    label: '攻防',
    title: () => '攻防',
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
      // 这一格的主线:同普通图层 2px、带右轴价签
      { key: 'ratio', title: '比值', color: '#78716c', kind: 'line', linewidth: 2, priceLabel: true },
      { key: 'ma', title: '均线', color: '#f59e0b', kind: 'line', linewidth: 2, priceLabel: true },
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
    compute: (pts, i, { series }) => {
      const dated = (p: LinePoint[]) => p.map((x) => ({ date: x.time, value: x.value }));
      const ratio = ratioSeries(dated(pts), dated(series.off ?? []));
      const fast = fastRegime(ratio, num(i, 'ma'), num(i, 'band'));
      const zones = zigzagRegimes(ratio, num(i, 'swing'));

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
  volume: {
    label: '成交量',
    title: () => '成交量',
    place: 'overlay',
    plots: () => [{ key: 'vol', title: '', color: '#71717a', kind: 'volume' }],
    // 没量的那根(Yahoo 缺值)不画,不当 0
    fromBars: (bars) => [
      bars.flatMap((b) =>
        b.volume === undefined ? [] : [{ time: b.time, value: b.volume, color: volumeColor(b.close >= b.open) }],
      ),
    ],
  },
};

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

/** 序列参数:[参数名, 注册表 id],按 schema 的顺序(取数请求与 ctx.series 都按它对) */
export function seriesInputs(id: IndicatorId, overrides: Inputs = {}): [string, string][] {
  const spec = INDICATORS[id].inputs ?? {};
  const values = inputsOf(id, overrides);
  return Object.keys(spec)
    .filter((k) => spec[k].kind === 'series')
    .map((k) => [k, String(values[k])]);
}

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
    typeof v === 'number' && Number.isFinite(v) && v >= spec.min && v <= spec.max && (!spec.int || Number.isInteger(v))
  );
}

/** 输入框里打的数夹到范围内、整数参数取整(同 TV 输入框):越界不丢回默认 */
export function clampInput(spec: Extract<InputSpec, { kind: 'number' }>, n: number): number {
  return Math.min(spec.max, Math.max(spec.min, spec.int ? Math.round(n) : n));
}
