// 纵轴上的补充绘制(插件接口 priceAxisPaneViews,画在图表库自己的纵轴画布上 → 多格、截图导出都自然带上):
// ① 轴头单位:数字上万的轴刻度除以 1000(上千万除以 100 万),轴顶写「×1,000」(同研报图),刻度不用把 0 写全;
// ② 多出来的纵轴(第 3、4 根…):图表库一格只给左右各一根看得见的轴,独立轴没有刻度 ——
//    把右轴设宽(minimumWidth),在多出来的那截里从左往右一根根画,刻度按那条线自己的 价格 ↔ 坐标 换算(对数 / 倒轴都对)。
import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  MouseEventParams,
  PriceFormat,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import { MismatchDirection, PriceScaleMode } from 'lightweight-charts';

/** 一根多出来的轴占的宽度 */
export const STRIP_W = 52;
// 相邻刻度至少隔这么多像素(同原生轴的疏密);轴顶留给单位字样的高度,刻度不进这一截
const MIN_GAP = 36;
export const HEAD_H = 18;

export type AxisUnit = { div: number; label: string };

/** 按这根轴上数据的最大绝对值定单位:上万 ×1,000、上千万 ×1M;更小的不缩 */
export function axisUnit(maxAbs: number): AxisUnit | undefined {
  if (maxAbs >= 1e7) return { div: 1e6, label: '×1M' };
  if (maxAbs >= 1e4) return { div: 1e3, label: '×1,000' };
  return undefined;
}

/** 刻度数字:按量级留小数(同原生轴的观感,不带尾随 0) */
export function fmtTick(v: number): string {
  const abs = Math.abs(v);
  return v.toLocaleString('en-US', { maximumFractionDigits: abs >= 100 ? 0 : abs >= 1 ? 2 : 4 });
}

/**
 * 带单位的轴:这根轴上各条线的价格格式(刻度、最新值标签、十字线标签都按单位缩)。
 * inHead:这个价位的刻度是否落进轴顶单位字样那一截 —— 是就不写字(只对刻度,不影响最新值 / 十字线标签),
 * 否则刻度字会被单位字样的底色压掉半截
 */
export function unitPriceFormat(unit: AxisUnit | undefined, inHead?: (price: number) => boolean): PriceFormat {
  if (!unit && !inHead) return { type: 'price', precision: 2, minMove: 0.01 };
  // 没单位、但轴顶有单位那一行(多出来的轴带单位):照图表库默认的两位小数写(负号同它用 U+2212),只把那一行里的刻度去掉
  const formatter = unit
    ? (p: number) => fmtTick(p / unit.div)
    : (p: number) => `${p < 0 ? '\u2212' : ''}${Math.abs(p).toFixed(2)}`;

  return {
    type: 'custom',
    formatter,
    tickmarksFormatter: (prices) => prices.map((p) => (inHead?.(p) ? '' : formatter(p))),
    minMove: 0.01,
  };
}

/** 线性刻度:按 1 / 2 / 5 × 10^k 挑步长,让刻度数接近 count */
export function linearTicks(lo: number, hi: number, count: number): number[] {
  if (!(hi > lo) || count < 1 || !Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  // 留一点容差:0.6 / 3 浮点出来是 0.20000000000000004,不容差会跳过 0.2 选成 0.5
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw * (1 - 1e-9)) ?? 10 * mag;
  const first = Math.ceil(lo / step) * step;
  const n = Math.floor((hi - first) / step + 1e-9) + 1;
  return Array.from({ length: Math.max(n, 0) }, (_, i) => Number((first + i * step).toPrecision(12)));
}

/** 对数轴下限 ≤ 0 时刻度往下画几个数量级 */
const LOG_SPAN = 8;

/**
 * 对数刻度:每个数量级取 1 / 2 / 5(太密就只取 1,还密就隔几个数量级取一个);范围窄到一个数量级以内时退回线性。
 * 自建轴可以上下拖得很开:轴顶换算会溢出成 Infinity(数量级个数无穷 → Array.from 抛 Invalid array length),
 * 或跨几百个数量级(每个数量级一个刻度,字叠成一条色带)—— 前者不出刻度,后者抽稀到 count 以内
 */
export function logTicks(lo: number, hi: number, count: number): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || count < 1 || !(hi > 0)) return [];
  // 下限 ≤ 0(轴缩得很开、轴底换算出 ≤ 0 的价格)时取到上限往下 LOG_SPAN 个数量级,不夹的话一个刻度都不出;
  // 正的下限不动:窄区间时图表库会加大公式的 offset,1e-4 以下的价格它照样分得开
  if (lo <= 0) lo = hi / 10 ** LOG_SPAN;
  if (!(hi > lo)) return [];
  if (hi / lo < 10) return linearTicks(lo, hi, count);
  const from = Math.floor(Math.log10(lo));
  const decades = Array.from({ length: Math.floor(Math.log10(hi)) - from + 1 }, (_, i) => 10 ** (from + i));
  const dense = decades.flatMap((d) => [d, 2 * d, 5 * d]).filter((v) => v >= lo && v <= hi);
  if (dense.length <= count) return dense;

  const inRange = decades.filter((v) => v >= lo && v <= hi);
  const stride = Math.ceil(inRange.length / count);
  return inRange.filter((_, i) => i % stride === 0);
}

/** 色块上的字色:同图表库原生最新值标签的取法(灰度 > 160 用黑字),浅色线(亮黄 / 亮绿)上白字看不清 */
export function textOn(bg: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(bg);
  if (!m) return '#ffffff';
  const [r, g, b] = m.slice(1).map((h) => Number.parseInt(h, 16));

  return 0.199 * r + 0.687 * g + 0.114 * b > 160 ? '#000000' : '#ffffff';
}

/** 一根多出来的轴:画谁的刻度、什么色、单位;tag = 最新值色块的颜色(同原生轴的最新值标签),没有就不画 */
export type Strip = {
  series: ISeriesApi<SeriesType>;
  color: string;
  unit?: AxisUnit;
  tag?: string;
};

/** 可视区某一端的那根的值(折线取值、蜡烛取收盘);那一根是空白占位 → undefined */
function visibleEnd(
  series: ISeriesApi<SeriesType>,
  chart: IChartApi | undefined,
  end: 'from' | 'to',
): number | undefined {
  const range = chart?.timeScale().getVisibleLogicalRange();
  if (!range) return undefined;
  // 同图表库的可视区取整(左 floor、右 ceil):最新值标签取 ceil(右端) 往左第一根,
  // 百分比 / 起点 100 的基准取 floor(左端) 往右第一根。右端用 floor 会差一根,和原生轴的标签对不上
  const [at, dir] =
    end === 'to'
      ? [Math.ceil(range.to), MismatchDirection.NearestLeft]
      : [Math.floor(range.from), MismatchDirection.NearestRight];
  const d = series.dataByIndex(at, dir);
  if (!d) return undefined;

  return 'value' in d ? d.value : 'close' in d ? d.close : undefined;
}

/**
 * 刻度写什么:价格 ↔ 刻度上的数。普通 / 对数写价格(上万按单位缩);百分比 / 起点 100 按「可视区第一根」换算,
 * 同图表库原生轴(它的基准也是可视区第一根,拖动时跟着变),不然线按百分比画、刻度却写原值。
 * base 缺(可视区里没有这条线的点)时退回写价格
 */
export type AxisSpace = {
  toLabel: (price: number) => number;
  fromLabel: (label: number) => number;
  text: (label: number) => string;
  ticks: (lo: number, hi: number, count: number) => number[];
};

export function axisSpace(mode: PriceScaleMode, base: number | undefined, unit: AxisUnit | undefined): AxisSpace {
  if (base && mode === PriceScaleMode.Percentage)
    return {
      toLabel: (p) => (p / base - 1) * 100,
      fromLabel: (v) => base * (1 + v / 100),
      text: (v) => `${fmtTick(v)}%`,
      ticks: linearTicks,
    };
  if (base && mode === PriceScaleMode.IndexedTo100)
    return { toLabel: (p) => (p / base) * 100, fromLabel: (v) => (v * base) / 100, text: fmtTick, ticks: linearTicks };

  return {
    toLabel: (p) => p,
    fromLabel: (v) => v,
    text: (v) => fmtTick(unit ? v / unit.div : v),
    ticks: mode === PriceScaleMode.Logarithmic ? logTicks : linearTicks,
  };
}

/**
 * 一根纵轴(左或右)上要补画的:轴自己的单位字样,以及(只右轴)多出来的几根轴。
 * slots = 整张图右侧留出的根数(各格取最多的那格,图表库各格的右轴等宽),本格的从左往右排在前面
 */
export type AxisDecor = {
  side: 'left' | 'right';
  head?: { text: string; color: string };
  strips: Strip[];
  slots: number;
  font: string;
  fontSize: number;
  /** 图表底色:单位字样垫一条底色,压在它下面的原生刻度(轴顶那一个)不再和它叠字 */
  bg: string;
};

/** 百分比 / 起点 100:刻度走换算后的数,不出单位 */
function isRelative(series: ISeriesApi<SeriesType>): boolean {
  const mode = series.priceScale().options().mode;
  return mode === PriceScaleMode.Percentage || mode === PriceScaleMode.IndexedTo100;
}

/** lineTop:轴线从哪儿起画(轴顶有单位那一行时从它下面起,字在线顶上,同研报图) */
function drawStrip(
  ctx: CanvasRenderingContext2D,
  { series, color, unit, tag }: Strip,
  x: number,
  height: number,
  lineTop: number,
  fontSize: number,
  chart: IChartApi | undefined,
): void {
  const top = series.coordinateToPrice(0);
  const bottom = series.coordinateToPrice(height);
  if (top === null || bottom === null) return;
  const mode = series.priceScale().options().mode;
  const relative = isRelative(series);
  // 基准用这条线自己可视区第一根:图表库在百分比 / 起点 100 下把每条线各按自己的第一根换算(轴上几条线起点不同也一样),
  // priceToCoordinate 用的也是它。别换成「整根轴最早的那根」—— 2026-11-18 试过,刻度和色块整体错位
  const space = axisSpace(mode, relative ? visibleEnd(series, chart, 'from') : undefined, unit);
  // 换算是单调增的(基准 > 0):刻度在「刻度上的数」里取整,再换回价格定高度
  const [lo, hi] = [Math.min(top, bottom), Math.max(top, bottom)].map(space.toLabel);
  const ticks = space.ticks(lo, hi, Math.max(2, Math.floor(height / MIN_GAP)));
  // 最新值色块的纵向位置与半高:压在它下面的刻度不画(原生轴会叠字)
  const last = tag === undefined ? undefined : visibleEnd(series, chart, 'to');
  const tagY = last === undefined ? null : series.priceToCoordinate(last);
  const tagHalf = fontSize / 2 + 3;

  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  // 轴线:用这条线的颜色贯穿整格高(同研报图)
  ctx.beginPath();
  ctx.moveTo(x + 0.5, lineTop);
  ctx.lineTo(x + 0.5, height);
  ctx.stroke();
  ticks.forEach((v) => {
    const y = series.priceToCoordinate(space.fromLabel(v));
    if (y === null || y < HEAD_H || y > height - 6) return;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 4, y);
    ctx.stroke();
    if (tagY !== null && Math.abs(y - tagY) < tagHalf + fontSize / 2) return;
    // 有单位那一行时,字的上半截会伸进那一行的刻度不写字(同原生轴的 inHead)
    if (lineTop && y < HEAD_H + fontSize / 2) return;
    ctx.fillText(space.text(v), x + 7, y);
  });
  if (tagY === null || last === undefined || tag === undefined || tagY < 0 || tagY > height) return;

  drawBadge(ctx, series, space, last, tag, x, tagY, tagHalf);
}

/** 轴上的价格色块(最新值 / 十字线标签共用):整根轴宽、垂直居中在 y */
function drawBadge(
  ctx: CanvasRenderingContext2D,
  series: ISeriesApi<SeriesType>,
  space: AxisSpace,
  price: number,
  bg: string,
  x: number,
  y: number,
  half: number,
): void {
  const mode = series.priceScale().options().mode;

  ctx.fillStyle = bg;
  ctx.fillRect(x + 1, y - half, STRIP_W - 2, half * 2);
  ctx.fillStyle = textOn(bg);
  // 两位小数(普通坐标同线的价格格式;百分比 / 起点 100 同原生轴的写法);放不下一根轴宽时退回刻度那种少小数的写法
  const label = space.toLabel(price);
  const full = isRelative(series)
    ? `${label.toFixed(2)}${mode === PriceScaleMode.Percentage ? '%' : ''}`
    : series.priceFormatter().format(price);
  const text = ctx.measureText(full).width <= STRIP_W - 7 ? full : space.text(label);
  ctx.fillText(text, x + 5, y);
}

/** 十字线横线落在 y 时,这根轴上写的价格(同原生轴的十字线标签,画在最新值色块之上) */
function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  series: ISeriesApi<SeriesType>,
  unit: AxisUnit | undefined,
  x: number,
  y: number,
  bg: string,
  fontSize: number,
  chart: IChartApi | undefined,
): void {
  const price = series.coordinateToPrice(y);
  if (price === null) return;
  const mode = series.priceScale().options().mode;
  const space = axisSpace(mode, isRelative(series) ? visibleEnd(series, chart, 'from') : undefined, unit);

  drawBadge(ctx, series, space, price, bg, x, y, fontSize / 2 + 3);
}

/** 轴顶一行里一个单位字样:x = 左端(轴画布坐标,可以伸出画布 —— 右轴伸进图表区是负数,左轴伸进图表区是超过轴宽) */
type HeadItem = { text: string; color: string; x: number; w: number };
// 相邻两个单位字样之间至少隔开
const HEAD_GAP = 6;

/**
 * 右轴轴顶一行的单位字样排位:从最外侧往里排,每个尽量写在自己那根轴的刻度上方(want = 左端),
 * 太长就往里(左)挪、不压外侧那个;最里面的放不下就伸进图表区顶上(x < 0)。right = 最外侧可用的右端
 */
export function layoutHeads(items: { want: number; w: number }[], right: number): number[] {
  return items.reduceRight<{ xs: number[]; limit: number }>(
    ({ xs, limit }, { want, w }) => {
      const x = Math.min(want, limit - w);
      return { xs: [x, ...xs], limit: x - HEAD_GAP };
    },
    { xs: [], limit: right },
  ).xs;
}

/** 这根纵轴(含多出来的几根)轴顶要写的单位字样,排好位置。width = 这根纵轴画布的宽 */
function headItems(ctx: CanvasRenderingContext2D, decor: AxisDecor, width: number): HeadItem[] {
  const { side, head, strips, slots } = decor;
  ctx.font = decor.font;
  const measure = (text: string) => ctx.measureText(text).width;
  // 左轴只有原生一根:靠内侧(右)对齐,太长就往图表区那边(右)伸,不往画布外伸
  if (side === 'left')
    return head ? [{ ...head, x: Math.max(2, width - 8 - measure(head.text)), w: measure(head.text) }] : [];

  const wanted = [
    ...(head ? [{ ...head, want: 8 }] : []),
    ...strips.flatMap((s, k) =>
      s.unit && !isRelative(s.series)
        ? [{ text: s.unit.label, color: s.color, want: width - (slots - k) * STRIP_W + 7 }]
        : [],
    ),
  ].map((it) => ({ ...it, w: measure(it.text) }));
  const xs = layoutHeads(wanted, width - 2);

  return wanted.map(({ text, color, w }, i) => ({ text, color, w, x: xs[i] }));
}

/** 纵轴画布:单位那一行(垫底色,压住轴顶那截原生刻度短线和边线)+ 多出来的几根轴 */
class Renderer implements IPrimitivePaneRenderer {
  constructor(
    private readonly decor: AxisDecor,
    private readonly chart: IChartApi | undefined,
    /** 十字线横线在本格的 y;鼠标不在本格 → undefined */
    private readonly crossY: number | undefined,
  ) {}

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    const { strips, slots, fontSize, bg } = this.decor;
    // biome-ignore lint/correctness/useHookAtTopLevel: useMediaCoordinateSpace 是 canvas 方法,不是 React hook
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize: { width, height } }) => {
      const heads = headItems(ctx, this.decor, width);

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      if (heads.length) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, HEAD_H);
      }
      heads.forEach((h) => {
        ctx.fillStyle = h.color;
        ctx.fillText(h.text, h.x, HEAD_H / 2);
      });
      // 有单位那一行时所有轴线都从它下面起:字太长会伸到旁边轴的上方,不能被那根轴线穿过。
      // 轴画在单位字样之后:最新值色块到了轴顶时压在字上面(同原生轴的最新值标签)
      const lineTop = heads.length ? HEAD_H : 0;
      strips.forEach((s, k) => {
        drawStrip(ctx, s, width - (slots - k) * STRIP_W, height, lineTop, fontSize, this.chart);
      });

      const y = this.crossY;
      const horz = this.chart?.options().crosshair.horzLine;
      if (y === undefined || y < 0 || y > height || !horz?.visible || !horz.labelVisible) return;
      strips.forEach((s, k) => {
        const x = width - (slots - k) * STRIP_W;
        drawCrosshair(ctx, s.series, s.unit, x, y, horz.labelBackgroundColor, fontSize, this.chart);
      });
    });
  }
}

/** 图表区画布:单位字样伸出纵轴的那截(垫底色,压住底下的线),接着纵轴画布上那一截画 */
class SpillRenderer implements IPrimitivePaneRenderer {
  constructor(
    private readonly decor: AxisDecor,
    private readonly axisWidth: number,
  ) {}

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    const { side, bg } = this.decor;
    const aw = this.axisWidth;
    // biome-ignore lint/correctness/useHookAtTopLevel: useMediaCoordinateSpace 是 canvas 方法,不是 React hook
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize: { width } }) => {
      // 轴画布坐标 → 图表区坐标:右轴在图表区右边(x + 图表区宽),左轴在左边(x − 轴宽)
      const shift = side === 'right' ? width : -aw;
      const spilled = headItems(ctx, this.decor, aw)
        .map((h) => ({ ...h, x: h.x + shift }))
        .filter((h) => (side === 'right' ? h.x < width : h.x + h.w > 0));

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      spilled.forEach((h) => {
        ctx.fillStyle = bg;
        ctx.fillRect(h.x - 3, 0, h.w + 6, HEAD_H);
        ctx.fillStyle = h.color;
        ctx.fillText(h.text, h.x, HEAD_H / 2);
      });
    });
  }
}

/** 挂在某根轴(左 / 右)上一条线上的插件:画这根轴的单位字样,右轴的还画多出来的几根轴 */
export class AxisDecorPrimitive implements ISeriesPrimitive<Time> {
  private decor?: AxisDecor;
  private param?: SeriesAttachedParameter<Time>;
  private crossY?: number;

  // 多出来的轴是自己画的,图表库不给它十字线标签:记下鼠标在本格的 y(十字线是 Normal 模式,横线就在鼠标处)
  private readonly onCrosshair = (e: MouseEventParams<Time>): void => {
    const pane = this.param?.series.getPane().paneIndex();
    const y = e.point && e.paneIndex === pane ? e.point.y : undefined;
    if (y === this.crossY) return;
    this.crossY = y;
    if (this.decor?.strips.length) this.param?.requestUpdate();
  };

  attached(param: SeriesAttachedParameter<Time>): void {
    this.param = param;
    param.chart.subscribeCrosshairMove(this.onCrosshair);
  }

  detached(): void {
    this.param?.chart.unsubscribeCrosshairMove(this.onCrosshair);
    this.param = undefined;
  }

  setDecor(decor: AxisDecor): void {
    this.decor = decor;
    this.param?.requestUpdate();
  }

  // 单位字样比纵轴宽时伸进图表区的那截;top:压在线上面(垫了底色)
  paneViews(): IPrimitivePaneView[] {
    const decor = this.decor;
    const series = this.param?.series;
    const chart = this.param?.chart;
    if (!decor || !series || !chart) return [];
    const axisWidth = chart.priceScale(decor.side, series.getPane().paneIndex()).width();

    return [{ zOrder: () => 'top', renderer: () => new SpillRenderer(decor, axisWidth) }];
  }

  priceAxisPaneViews(): IPrimitivePaneView[] {
    const decor = this.decor;
    // normal:画在原生刻度之后(底色能压住轴顶那截的刻度短线)、最新值标签和十字线标签之前(鼠标移到轴顶时标签不被单位字样盖住)
    return decor
      ? [{ zOrder: () => 'normal', renderer: () => new Renderer(decor, this.param?.chart, this.crossY) }]
      : [];
  }
}
