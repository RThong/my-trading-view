// ChartDoc 的渲染层(图表编辑器与固定面板共用):只吃「ChartDoc + 取到的数据」,直接用 lightweight-charts v5 API。
// 图只建一次;之后每次文档变化按图层 id 增量对账(加 / 删 / 换格 / 换轴 / 改色 / 倒轴 / 对数),不重建整张图,
// 所以加格删格时缩放与十字线状态都还在。
import { type RefObject, useEffect, useRef } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  LineType,
  PriceScaleMode,
  type AutoscaleInfoProvider,
  type CandlestickData,
  type IChartApi,
  type IPaneApi,
  type IPriceLine,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type ISeriesApi,
  type LineWidth,
  type SeriesDataItemTypeMap,
  type SeriesDefinition,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import {
  CHART_OPTIONS,
  FULL_HEIGHT,
  FULL_HEIGHT_AREA,
  REF_LINE,
  boxAutoscaleProvider,
  fullHeightScale,
  periodKey,
  timelineSlots,
  volumeStripScale,
  type LinePoint,
} from '../../chart/core';
import { BACKGROUND_ALPHA, SIGNED_DOWN, SIGNED_UP, TRANSPARENT, VOLUME_ALPHA, withAlpha } from '../../chart/palette';
import type { Interval } from '../../hooks/interval';
import { chartThemeOptions, getTheme, useTheme } from '../../hooks/theme';
import {
  DEFAULT_MARGINS,
  isMarkLayer,
  liveScaleIds,
  markColor,
  scaleMode,
  type ChartDoc,
  type Layer,
  type Pane,
  type ScaleMode,
} from './chartDoc';
import { drawnKind } from './registry';
import {
  allSevenDay,
  positiveScale,
  expandIndicators,
  isPlotLayer,
  markerHost,
  plotSpecOf,
  isVolumePlot,
  layerMarks,
  plotId,
  plotsOf,
  type LayerData,
} from './layerPoints';
import { BandFillPrimitive } from '../../chart/primitives/bandFill';
import { DayBandPrimitive } from '../../chart/primitives/dayBand';
import { commonRange } from './useSeriesData';
import { latestIso } from '../../../shared/calc/isoDate';

/** 折线是 Line;符号柱、事件竖线是 Histogram;背景色带是 Area。拖线 / 选中高亮只对折线(见 useLineDrag) */
export type LayerSeries = Map<string, ISeriesApi<SeriesType>>;

/**
 * 每张图横轴上占位格的日期(见下方时间轴占位序列)。画线换算日期 ↔ 下标要把它们算进去:
 * 占位序列只灌空白点,而 lw 的 series.data() 不返回空白点,从 series 上读不到
 */
export const timelineSlotsOf = new WeakMap<IChartApi, string[]>();
type Kind = NonNullable<Layer['render']>['kind'];
/**
 * 上次灌给某图层的数据、当时的画法和颜色:画法变了(符号柱 ↔ 事件)同一份点也要重灌,点的颜色 / 值不一样;
 * 标记图层(竖线、背景色带)的颜色逐点写在数据里(会盖过 series 的 color 选项),改色 / 改竖线透明度也得重灌(color = markColor)
 */
type Fed = { src: unknown[]; kind: Kind; color: string };

// 原样自动缩放。轴上去掉范围框时也要显式写回它:lw-charts 合并选项会跳过 undefined,不写就沿用旧框
const PASS_AUTOSCALE: AutoscaleInfoProvider = (base) => base();

// 坐标模式 → lw-charts 的轴模式(百分比 / 起点 100 的基准 = 可视区第一个点,lw 原生行为,同 TradingView)
const LW_SCALE_MODE: Record<ScaleMode, PriceScaleMode> = {
  normal: PriceScaleMode.Normal,
  log: PriceScaleMode.Logarithmic,
  percent: PriceScaleMode.Percentage,
  indexed: PriceScaleMode.IndexedTo100,
};

type KindDef = {
  def: SeriesDefinition<SeriesType>;
  /** 喂给这种 series 的原料(蜡烛读 K 线,其余读点);引用变了才重灌 */
  input: (d: LayerData) => unknown[] | undefined;
  data: (layer: Layer, d: LayerData) => unknown[];
};

/**
 * 画法表的一项。泛型把「series 种类」和「换出来的点」绑在一起:缺了这种 series 的必填字段、字段类型不对,在这里就编译报错
 * (多写了它不认的字段 TS 查不出 —— 回调返回值不做多余属性检查,比如面积图写成 color 而不是 topColor 要靠浏览器里看)。
 * 出了这一层表里只剩宽类型,建 series 时不用再断言;灌数据那一处(setData)按宽类型断言一次
 */
function kindDef<T extends SeriesType>(
  def: SeriesDefinition<T>,
  data: (layer: Layer, pts: LinePoint[]) => SeriesDataItemTypeMap[T][],
): KindDef {
  return {
    def: def as SeriesDefinition<SeriesType>,
    input: (d) => d.display,
    data: (layer, d) => data(layer, d.display),
  };
}

/**
 * 每种画法:用哪种 lw-charts series、点怎么换。符号柱逐点上色;事件竖线值恒为 1;
 * 背景色带值恒为 1、标记非 0 的日子上色其余透明,用面积图(柱子之间有缝,放大后一段会碎成竖纹,同分位带)
 */
const KINDS: Record<Kind, KindDef> = {
  line: kindDef(LineSeries, (_layer, pts) => pts),
  signed: kindDef(HistogramSeries, (_layer, pts) =>
    pts.map((p) => ({ ...p, color: p.value >= 0 ? SIGNED_UP : SIGNED_DOWN })),
  ),
  // 成交量柱:点自带涨跌色(见 layerPoints 的 tint);没带的用 series 选项里的图层颜色
  volume: kindDef(HistogramSeries, (_layer, pts) => pts),
  events: kindDef(HistogramSeries, (layer, pts) => {
    const color = markColor(layer);
    return pts.map((p) => ({ time: p.time, value: 1, color }));
  }),
  // 蜡烛读 K 线不读点:涨跌颜色由 series 选项定(见 seriesOptions),图层颜色不起作用
  candle: {
    def: CandlestickSeries as SeriesDefinition<SeriesType>,
    input: (d) => d.bars,
    data: (_layer, d): CandlestickData[] => d.bars ?? [],
  },
  // 背景色带:面积图本身全透明,只留着占轴、图例、显示 / 隐藏;色块由 DayBandPrimitive 按整根 K 线宽度画(见下面的 effect)。
  // 不直接用面积图上色:它只能在相邻两根 K 线的中心之间填,标记日会多出半根(周末两根画成三根宽,2026-11-15 实测)
  background: kindDef(AreaSeries, (_layer, pts) =>
    pts.map((p) => ({ time: p.time, value: 1, topColor: TRANSPARENT, bottomColor: TRANSPARENT })),
  ),
  // 箭头标记:自己的 series 不灌点(只占图例与显隐),三角由宿主 series 上的 markers 插件画(见下面的 effect)
  markers: kindDef(LineSeries, () => []),
};

/**
 * 指标自带的分界线(RSI 30/50/70)有绝对含义:撑住自动缩放,数据只在 40~60 走时线也不被裁出屏外。
 * 只管指标子线:用户自己加的参考线保持原样(不撑轴)
 */
function levelRange(layer: Layer): [number, number] | undefined {
  const prices = isPlotLayer(layer) ? (layer.refLines ?? []).map((r) => r.price) : [];
  return prices.length ? [Math.min(...prices), Math.max(...prices)] : undefined;
}

/** 两个「至少撑到」的范围取并集;缺一个就用另一个 */
function expandRange(a: [number, number] | undefined, b: [number, number] | undefined): [number, number] | undefined {
  return a && b ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : (a ?? b);
}

/** 各画法的 series 选项。每次对账整份写回,改色 / 换轴 / 显隐 / 范围框都走这里 */
function seriesOptions(layer: Layer, pane: Pane, fitTargets: Set<string>) {
  const hidden = !!layer.hidden;
  // 背景色带的颜色逐点写在数据里(见 KINDS),选项里只关掉线和标记
  if (drawnKind(layer) === 'background')
    return { ...FULL_HEIGHT_AREA, priceScaleId: `mark-${layer.id}`, visible: !hidden };
  if (isMarkLayer(layer))
    return {
      color: layer.color,
      priceScaleId: `mark-${layer.id}`,
      visible: !hidden,
      lastValueVisible: false,
      priceLineVisible: false,
      autoscaleInfoProvider: FULL_HEIGHT,
    };

  const scale = pane.scales.find((sc) => sc.id === layer.scale);
  // 轴的范围框落到这根轴上每条线的自动缩放上,轴取并集(语义见 boxAutoscaleProvider)
  const autoscaleInfoProvider =
    boxAutoscaleProvider(scale?.clampVisibleTo, expandRange(scale?.expandVisibleTo, levelRange(layer))) ??
    PASS_AUTOSCALE;
  // 蜡烛:涨绿跌红(同符号柱的两色),图层颜色不起作用。
  // 被叠加的 A 隐藏时同折线(见下):照旧进自动缩放撑住 A 轴,只是画成透明 —— 蜡烛没有 lineVisible 可关
  if (drawnKind(layer) === 'candle') {
    const [up, down] = hidden ? ['transparent', 'transparent'] : [SIGNED_UP, SIGNED_DOWN];
    return {
      priceScaleId: layer.scale,
      visible: !hidden || fitTargets.has(layer.id),
      lastValueVisible: !hidden,
      autoscaleInfoProvider,
      upColor: up,
      downColor: down,
      borderUpColor: up,
      borderDownColor: down,
      wickUpColor: up,
      wickDownColor: down,
    };
  }
  if (drawnKind(layer) === 'volume')
    return {
      color: withAlpha(layer.color, VOLUME_ALPHA),
      priceScaleId: layer.scale,
      // 成交量指标的最新值标签按 K / M 缩写(同 TradingView 右轴上的 592.41K)
      ...(isVolumePlot(layer) && { priceFormat: { type: 'volume' as const } }),
      visible: !hidden,
      lastValueVisible: !hidden,
      base: 0,
      autoscaleInfoProvider,
    };
  if (drawnKind(layer) === 'signed')
    return {
      priceScaleId: layer.scale,
      visible: !hidden,
      lastValueVisible: !hidden && (!isPlotLayer(layer) || !!plotSpecOf(layer)?.priceLabel),
      base: 0,
      autoscaleInfoProvider,
    };

  // 隐藏 = visible: false:不画、不进自动缩放(lw-charts 自带);图例读数取自 layerPoints,不受影响。
  // 例外是被叠加的 A:B 轴每帧按 A 轴的范围换算(useFitSync),A 不进自动缩放的话 A 轴定住、B 也跟着定住 —— 只关线和标签
  const step = layer.render?.kind === 'line' && layer.render.step;
  return {
    color: layer.color,
    // 阶梯线:低频序列(季频 r*)两次发布之间值不变,画成斜坡等于凭空造出中间值。每次都写,关掉时才能改回来
    lineType: step ? LineType.WithSteps : LineType.Simple,
    priceScaleId: layer.scale,
    visible: !hidden || fitTargets.has(layer.id),
    lineVisible: !hidden,
    // 指标子线(EMA 一组、布林带四条…)缺省不出右轴最新值标签:十来个标签会把现货自己的价签埋掉,读数看图例(同旧期权页);
    // plot 定义里开了 priceLabel 的(攻防的比值、均线)照出
    lastValueVisible: !hidden && (!isPlotLayer(layer) || !!plotSpecOf(layer)?.priceLabel),
    crosshairMarkerVisible: !hidden,
    autoscaleInfoProvider,
  };
}

function createLayerSeries(chart: IChartApi, layer: Layer, opts: object, paneIndex: number): ISeriesApi<SeriesType> {
  const kind = drawnKind(layer);
  const s = chart.addSeries(
    KINDS[kind].def,
    // 指标子线缺省画细线(1px,同旧期权页),让主线 / 蜡烛压得住;plot 定义里写了线宽的照写的
    {
      ...opts,
      ...(kind === 'line' && {
        lineWidth: (isPlotLayer(layer) ? (plotSpecOf(layer)?.linewidth ?? 1) : 2) as LineWidth,
      }),
      priceLineVisible: false,
    },
    paneIndex,
  );
  if (isMarkLayer(layer)) fullHeightScale(s);
  if (isVolumePlot(layer)) volumeStripScale(s);
  return s;
}

type Options = {
  /** 拖完分隔条后读回的各格高度比例(写回 JSON,保持 JSON 是唯一真源)。 */
  onStretches: (stretches: number[]) => void;
  /** 页头周期:变了就重新对准(否则整段换数据后柱宽不变,月线会挤在最右边一小条) */
  interval: Interval;
  /**
   * 对准到哪:common = 所有线都有数据的那一段(编辑器:临时拼的线历史长短不一,短的不挤在右边);
   * { from } = 从这天到最新(固定面板:QQQ 1999 起、美债 10Y 1990 起这类长历史,全段显示会把其余格挤在右边一小截;
   * 用户定 2018 起,与以前全站的视野一致);{ from, to } 各自缺省 = 共同时段起点 / 最新(出图链接的 from / to)。
   * 文档自带 range 时以 range 为准(出图链接另给了 from / to 的,由出图页先去掉 range)。都能往左拖看更早的历史
   */
  fit: 'common' | { from?: string; to?: string };
};

const STRETCH_EPS = 1e-3;
// 读回的比例只留 3 位小数:JSON 里不出现 0.6734129… 这种噪音,也不影响观感。
function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

export function useDocChart(
  containerRef: RefObject<HTMLDivElement | null>,
  doc: ChartDoc,
  data: Record<string, LayerData>,
  { onStretches, interval, fit }: Options,
) {
  // 渲染用展开后的文档:指标图层换成它的各条子线(见 layerPoints 的 expandIndicators),其余原样
  const view = expandIndicators(doc);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<LayerSeries>(new Map());
  // 每条图层上次 setData 的数组引用:引用没变就不重设(改色 / 换轴不该触发整段重灌数据)。
  const fedRef = useRef(new Map<string, Fed>());
  // lw-charts 格对象 → 它上次对应的文档格 id。对应关系变了 = 这块 lw 格装的是「新的格」,要把内置轴设回默认,
  // 见纵轴那个 effect。只认格对象身份不够:lw 会复用旧格对象(最后一格永不删除;移走某格唯一的线后别的线会挪进来)
  const paneOwnerRef = useRef(new Map<IPaneApi<Time>, string>());
  // 上次对准视图时的周期:只在 effect 里读写,不参与渲染
  const alignedIntervalRef = useRef(interval);
  // 上次对准时文档的可视区:变了(导入 / 改 JSON 换了 range,数据已在缓存里、不会有新线到位)也要对准一次
  const alignedRangeRef = useRef<string | undefined>(undefined);
  // 图还没有宽度时(挂在被盖住的页面里,如编辑器盖在自建 tab 上、数据又已在缓存)lw 会忽略 setVisibleRange,
  // 对准动作先存这里,等第一次有宽度再做(只在 effect / 回调里读写,不参与渲染)
  const pendingAlignRef = useRef<(() => void) | null>(null);
  // 时间轴占位序列(只有空白点、不画任何东西),见 timelineSlots;上次灌的 起点|终点|周期,没变就不重灌
  const fillerRef = useRef<ISeriesApi<'Line'> | null>(null);
  const fillerKeyRef = useRef('');
  // 最新回调放 ref:监听器只挂一次,不随调用方每次渲染的新函数引用重挂
  const onStretchesRef = useRef(onStretches);
  useEffect(() => {
    onStretchesRef.current = onStretches;
  });

  // 建图 / 销毁
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      ...CHART_OPTIONS,
      crosshair: { mode: 0 }, // Normal:十字线跟鼠标走,不吸附到某条线
      layout: { panes: { enableResize: true } },
      // 默认最窄 0.5px/根:2018 起的日线约 2200 根,常见屏宽下放不下,「对准共同时段」会落到 2019 年中
      // lockVisibleTimeRangeOnResize:图宽一变(收起侧栏、拉窗口)保持可视日期范围,而不是默认的保持右端和每根宽度、
      // 把左边那截切掉 —— 「叠加对比」按的就是可视区间,收起时框好的区间展开后不能悄悄变窄
      timeScale: { ...CHART_OPTIONS.timeScale, minBarSpacing: 0.1, lockVisibleTimeRangeOnResize: true },
    });
    chart.applyOptions(chartThemeOptions(getTheme()));
    chartRef.current = chart;
    // 独立的隐形轴 id:不和任何图层共轴,也不会被当成右轴的宿主(见 useAxisDecor 的 nativeWidth)
    fillerRef.current = chart.addSeries(
      LineSeries,
      { priceScaleId: 'mtv-timeline', lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false },
      0,
    );
    fillerKeyRef.current = '';
    const series = seriesRef.current;
    const fed = fedRef.current;
    const onSize = (width: number) => {
      if (width <= 0 || !pendingAlignRef.current) return;
      pendingAlignRef.current();
      pendingAlignRef.current = null;
    };
    chart.timeScale().subscribeSizeChange(onSize);

    return () => {
      chart.timeScale().unsubscribeSizeChange(onSize);
      chart.remove();
      chartRef.current = null;
      fillerRef.current = null;
      series.clear();
      fed.clear();
    };
  }, [containerRef]);

  // 切明暗主题:只换画布颜色,不重建图
  const theme = useTheme();
  useEffect(() => {
    chartRef.current?.applyOptions(chartThemeOptions(theme));
  }, [theme]);

  // 结构对账:文档 → series 集合(数据由下一个 effect 管)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    reconcile(chart, seriesRef.current, fedRef.current, view);
  }, [view]);

  // 时间轴按日历铺开:最早一点到最晚一点之间每个工作日占一格(放在数据 effect 前,对准横轴时格子已经铺好)
  useEffect(() => {
    const filler = fillerRef.current;
    if (!filler) return;

    const spans = Object.values(data).flatMap((d) => (d.display.length ? [d.display] : []));
    const from = spans.map((p) => p[0].time).sort()[0];
    const to = spans
      .map((p) => p.at(-1)!.time)
      .sort()
      .at(-1);
    const key = `${from}|${to}|${interval}`;
    if (!from || !to || key === fillerKeyRef.current) return;

    fillerKeyRef.current = key;
    // 左边多出格子时 lw 按格号保持视图,会把可视日期整体推走 → 按日期记下、灌完设回
    const ts = chartRef.current?.timeScale();
    const kept = ts?.getVisibleRange();
    const slots = timelineSlots(from, to, interval);
    filler.setData(slots.map((time) => ({ time })));
    if (chartRef.current) timelineSlotsOf.set(chartRef.current, slots);
    if (kept) ts?.setVisibleRange(kept);
  }, [data, interval]);

  // 数据:只给新建的、或数据引用变了的图层 setData
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const layers = view.panes.flatMap((p) => p.layers);
    // 要重灌的:新建的、或数据引用变了的图层(改色、换格都不会换数据引用)
    const stale = layers.flatMap((l) => {
      const s = seriesRef.current.get(l.id);
      const d = data[l.id];
      const kind = drawnKind(l);
      const src = d && KINDS[kind].input(d);
      const prev = fedRef.current.get(l.id);
      // 标记图层的颜色逐点写在数据里:实际画出来的颜色变了(改色 / 改竖线透明度)就得重灌
      const tint = markColor(l);
      const changed = !prev || prev.src !== src || prev.kind !== kind || (isMarkLayer(l) && prev.color !== tint);
      // had:这条之前灌过非空数据(换画法 / 数据刷新),不算「第一次到位」,不去动横轴
      return s && d && src && changed ? [{ l, s, d, src, kind, tint, had: (prev?.src.length ?? 0) > 0 }] : [];
    });
    stale.forEach(({ l, s, d, src, kind, tint }) => {
      s.setData(KINDS[kind].data(l, d) as never);
      fedRef.current.set(l.id, { src, kind, color: tint });
    });
    // 这一轮有没有图层「第一次拿到真数据」(新加的线 / 加载完成)。隐藏的线、标记图层不参与:
    // 看不见的短历史线不该把视图截短;竖线 / 色带是标记,不是一段该对准的数据。
    // 但图上只有标记图层时就按它们对准,不然视图停在默认位置,色带挤在右边一截
    const visible = layers.filter((l) => !l.hidden);
    // 指标子线不参与(用户定,同 TradingView 加指标不挪视图):EMA200 这类开头要先攒一段才有值,算进来起点会被推后
    const lines = visible.filter((l) => !isMarkLayer(l) && !isPlotLayer(l));
    const seriesIds = new Set((lines.length ? lines : visible).map((l) => l.id));
    const arrived = stale.filter(({ l, src, had }) => seriesIds.has(l.id) && src.length > 0 && !had);

    // 有新线到位、或换了周期,就把横轴对准「所有线都有数据的那一段」:长历史的线不截,往左拖还在,
    // 只是不让短历史的线挤在右边。其余时候缩放归用户,删线 / 改色 / 数据刷新不动视图。
    const intervalChanged = alignedIntervalRef.current !== interval;
    const rangeKey = view.range && `${view.range.from}|${view.range.to ?? ''}`;
    const rangeChanged = alignedRangeRef.current !== rangeKey;
    if (arrived.length === 0 && !intervalChanged && !rangeChanged) return;
    const seriesPts = [...seriesIds].map((id) => data[id]?.display ?? []);
    const range = commonRange(seriesPts);
    // 换周期时数据可能还没到:等有数据的那一轮再对准,别把「已对准」提前记上
    if (!range && !seriesPts.some((p) => p.length)) return;

    alignedIntervalRef.current = interval;
    alignedRangeRef.current = rangeKey;
    const withData = seriesPts.filter((p) => p.length > 0);
    const latest = withData.length ? latestIso(withData.map((p) => p.at(-1)!.time)) : undefined;
    const earliest = withData.map((p) => p[0].time).sort()[0];
    const to = fit === 'common' ? undefined : (fit.to ?? latest);
    // 只给截止日、且它早于共同时段起点时,起点退到最早有数据的那天(否则区间反向,lw 会抛)
    const start = range && to && range.from < to ? range.from : earliest;
    const from = fit === 'common' ? undefined : (fit.from ?? start);
    // 文档的 range 没写止日 = 到最新
    const docRange = view.range &&
      latest &&
      view.range.from < (view.range.to ?? latest) && { from: view.range.from, to: view.range.to ?? latest };
    const target = docRange || (fit === 'common' ? range : from && to && from < to && { from, to });
    const ts = chart.timeScale();
    const align = () =>
      // 周末口径按原文档判:展开后的子线只留源线,指标的序列参数(攻防的进攻腿)丢了,会和取数时的判断不一致
      target ? ts.setVisibleRange(snapToPeriod(target, interval, allSevenDay(doc))) : ts.fitContent();
    if (ts.width() > 0) {
      pendingAlignRef.current = null;
      align();
    } else pendingAlignRef.current = align;
  }, [doc, view, data, interval, fit]);

  // 纵轴显示模式(倒轴 / 对数)与上下留白。放在结构与数据之后:对数要看数据,轴上有 ≤0 的值就按普通坐标画。
  // 内置左右轴每格都在,没声明的也要明确设回默认(轴被回收后再挂上图层,不能沿用旧状态)。
  // 留白逐根轴写,不用整图的 overlayPriceScales:那个会连带改掉色块 / 分位带 / 成交量条的隐形轴
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const panes = chart.panes();
    const m = view.margins ?? DEFAULT_MARGINS;
    const scaleMargins = { top: m.top / 100, bottom: m.bottom / 100 };
    // 文档里已没有的格 / 图里已删掉的 lw 格,对应关系作废(清空后再加线时新格可能复用同一个 id)
    const live = new Set(panes);
    const docIds = new Set(view.panes.map((p) => p.id));
    [...paneOwnerRef.current].forEach(([api, id]) => {
      if (!live.has(api) || !docIds.has(id)) paneOwnerRef.current.delete(api);
    });

    view.panes.forEach((pane, i) => {
      const api = panes[i];
      if (!api) return;
      // 新格(或 lw 格换了主人):lw-charts 写某一格内置轴的选项时会顺手 merge 进整张图的全局选项,新格按全局建轴;
      // 旧格对象被复用时还带着上一个主人的手动范围。两种都会让新线落在别处的范围里、整格空白 —— 设回自动
      if (paneOwnerRef.current.get(api) !== pane.id) {
        api.priceScale('right').setAutoScale(true);
        api.priceScale('left').setAutoScale(true);
        paneOwnerRef.current.set(api, pane.id);
      }
      const byId = new Map(pane.scales.map((sc) => [sc.id, sc]));
      const ids = new Set(['right', 'left', ...liveScaleIds(pane)]);
      // 成交量条的隐形轴只占底部一截(volumeStripScale),不吃留白
      const strips = new Set(pane.layers.filter(isVolumePlot).map((l) => l.scale));
      ids.forEach((id) => {
        const sc = byId.get(id);
        const ps = api.priceScale(id);
        const cur = ps.options();
        const invertScale = !!sc?.invert;
        const m = scaleMode(sc);
        const mode = m !== 'normal' && positiveScale(pane, id, data) ? LW_SCALE_MODE[m] : PriceScaleMode.Normal;
        // 只写真变了的那一项:哪怕写回同样的 mode,lw-charts 也会按数据重算显示范围,
        // 把用户手动拖好的纵轴缩放冲掉(实测:加一格时主图纵轴被重置)
        if (cur.invertScale !== invertScale) ps.applyOptions({ invertScale });
        if (cur.mode !== mode) ps.applyOptions({ mode });
        const sm = cur.scaleMargins;
        if (!strips.has(id) && (sm.top !== scaleMargins.top || sm.bottom !== scaleMargins.bottom))
          ps.applyOptions({ scaleMargins });
      });
    });
  }, [view, data]);

  // 水平线(基线、参考线、分位 P5 / P95):文档或数据变了就整套重画。分位线要看数据,所以不放进结构对账。
  // 记下画在哪条 series 上:换画法时 series 被删了重建,旧线跟着旧 series 没了,不能再去删
  const priceLinesRef = useRef(new Map<string, { s: ISeriesApi<SeriesType>; lines: IPriceLine[] }>());
  useEffect(() => {
    const drawn = priceLinesRef.current;
    [...drawn].forEach(([id, { s, lines }]) => {
      if (seriesRef.current.get(id) !== s) return;
      lines.forEach((pl) => {
        s.removePriceLine(pl);
      });
    });
    drawn.clear();

    view.panes
      .flatMap((p) => p.layers)
      // 隐藏的线不画(被叠加的 A 隐藏时 series 仍 visible,线会留着);标记图层没有值
      .filter((l) => !l.hidden && !isMarkLayer(l))
      .forEach((l) => {
        const s = seriesRef.current.get(l.id);
        if (!s) return;
        const lines = layerMarks(l, data[l.id]?.display ?? []).lines.map((rl) =>
          s.createPriceLine({ ...REF_LINE, ...(rl.color && { color: rl.color }), price: rl.price, title: rl.title }),
        );
        drawn.set(l.id, { s, lines });
      });
  }, [view, data]);

  // 分隔条拖完:读回各格比例。原生拖拽改的是图内状态,不读回的话下次结构变化会被 JSON 里的旧值盖掉。
  // 挂在 window 上:lw-charts 允许拖出图外再松手(它自己在 documentElement 上听 mouseup),
  // 只听容器会漏掉这种松手。比例没变时 setStretches 返回原文档,不触发重渲染。
  useEffect(() => {
    const onUp = () => {
      const chart = chartRef.current;
      if (!chart) return;
      onStretchesRef.current(chart.panes().map((p) => round3(p.getStretchFactor())));
    };
    window.addEventListener('pointerup', onUp);

    return () => window.removeEventListener('pointerup', onUp);
  }, []);

  // 布林带通道填色:挂在声明了 fillTo 的那条子线上(lw-charts 没有原生线间填充,见 chart/primitives/bandFill)。
  // 隐藏的图层不填,单独藏了上 / 下轨的也不填;子线被删了重建(换画法)时旧图元跟着旧 series 没了,重新挂
  const fillsRef = useRef(new Map<string, { s: ISeriesApi<SeriesType>; prim: BandFillPrimitive }>());
  useEffect(() => {
    const fills = fillsRef.current;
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
    const wantedIds = new Set(wanted.map((w) => w.id));
    [...fills].forEach(([id, f]) => {
      const live = seriesRef.current.get(id) === f.s;
      if (wantedIds.has(id) && live) return;
      if (live) f.s.detachPrimitive(f.prim);
      fills.delete(id);
    });

    wanted.forEach((w) => {
      const s = seriesRef.current.get(w.id);
      if (!s) return;
      const f = fills.get(w.id) ?? { s, prim: new BandFillPrimitive() };
      if (!fills.has(w.id)) {
        s.attachPrimitive(f.prim);
        fills.set(w.id, f);
      }
      const lower = new Map((data[w.other]?.display ?? []).map((pt) => [pt.time, pt.value]));
      const band = (data[w.id]?.display ?? []).flatMap((pt) => {
        const lo = lower.get(pt.time);
        return lo === undefined ? [] : [{ time: pt.time, upper: pt.value, lower: lo }];
      });
      f.prim.setData(band, w.color);
    });
  }, [doc, data]);

  // 背景色带的色块:挂在背景层的 series 上,按标记日整根 K 线宽度画(见 chart/primitives/dayBand)。
  // 背景层被删 / 换画法重建时旧图元跟着旧 series 没了,重新挂;周 / 月线下背景层没有点,色块自然为空。
  // 读展开后的文档:指标的背景类 plot(攻防慢线 / 快线)展开成类别子线后才是背景层(见 layerPoints 的 expandLayer)
  const bandsRef = useRef(new Map<string, { s: ISeriesApi<SeriesType>; prim: DayBandPrimitive }>());
  useEffect(() => {
    const bands = bandsRef.current;
    const wanted = view.panes.flatMap((p) => p.layers).filter((l) => drawnKind(l) === 'background');
    const wantedIds = new Set(wanted.map((l) => l.id));
    [...bands].forEach(([id, b]) => {
      const live = seriesRef.current.get(id) === b.s;
      if (wantedIds.has(id) && live) return;
      if (live) b.s.detachPrimitive(b.prim);
      bands.delete(id);
    });

    wanted.forEach((l) => {
      const s = seriesRef.current.get(l.id);
      if (!s) return;
      const b = bands.get(l.id) ?? { s, prim: new DayBandPrimitive() };
      if (!bands.has(l.id)) {
        s.attachPrimitive(b.prim);
        bands.set(l.id, b);
      }
      const times = (data[l.id]?.display ?? []).filter((pt) => pt.value !== 0).map((pt) => pt.time);
      const r = l.render?.kind === 'background' ? l.render : undefined;
      b.prim.setData(times, withAlpha(l.color, r?.opacity ?? BACKGROUND_ALPHA), !!r?.strip);
    });
  }, [view, data]);

  // 箭头标记:同一格的标记图层合起来,挂在这格的蜡烛(没有就第一条普通线,见 layerPoints 的 markerHost)上(lw 的 series markers 跟着 K 线走)。
  // 宿主 series 重建了就连插件一起重挂。autoScale 关掉:开着时插件给纵轴上下各留约 30~50px 放三角,
  // 上格本来就矮,QQQ 轴会被撑出一截(底部露出 0);三角落在原有的轴边距里就够了。
  // 读展开后的文档:指标的箭头 plot(轮动阶段的分型 / 确认 / A 候选)展开成标记子线后才是标记图层
  const markersRef = useRef(new Map<number, { s: ISeriesApi<SeriesType>; api: ISeriesMarkersPluginApi<Time> }>());
  useEffect(() => {
    const plugins = markersRef.current;
    const wanted = new Map(
      view.panes.flatMap((pane, i) => {
        const host = markerHost(pane.layers);
        const s = host && seriesRef.current.get(host.id);
        const marks = pane.layers
          .filter((l) => l.render?.kind === 'markers' && !l.hidden)
          .flatMap((l) => layerMarkers(l, data));
        return s && marks.length ? [[i, { s, marks }] as const] : [];
      }),
    );
    [...plugins].forEach(([i, p]) => {
      if (wanted.get(i)?.s === p.s) return;
      p.api.detach();
      plugins.delete(i);
    });

    wanted.forEach(({ s, marks }, i) => {
      const sorted = [...marks].sort((a, b) => String(a.time).localeCompare(String(b.time)));
      const p = plugins.get(i);
      if (p) p.api.setMarkers(sorted);
      else plugins.set(i, { s, api: createSeriesMarkers(s, sorted, { autoScale: false }) });
    });
  }, [view, data]);

  return { chartRef, seriesRef };
}

/** 箭头标记图层 → lw 的 series markers:up = K 线下方朝上,down = 上方朝下;按值查文字 */
function layerMarkers(l: Layer, data: Record<string, LayerData | undefined>): SeriesMarker<Time>[] {
  if (l.render?.kind !== 'markers') return [];
  const { shape, text } = l.render;

  return (data[l.id]?.display ?? []).map((p) => ({
    time: p.time as Time,
    shape: shape === 'up' ? ('arrowUp' as const) : ('arrowDown' as const),
    position: shape === 'up' ? ('belowBar' as const) : ('aboveBar' as const),
    color: l.color,
    ...(text?.[String(p.value)] && { text: text[String(p.value)] }),
  }));
}

/**
 * lw 把日期换成 K 线时取「第一根不早于它的」,所以截止日要先落到一根真实存在的 K 线上,否则多画一根:
 * - 粗周期(周 / 月 / 季 / 年)K 线标在期初 → 起止日都换成所在那一期的期初(起始日不换会丢一根)
 * - 日线没有周末格(全是 7 天序列的图除外)→ 截止日是周末就退到周五
 * 换完首尾颠倒(range 比一期还短)就照原样给
 */
function snapToPeriod(
  r: { from: string; to: string },
  interval: Interval,
  sevenDay: boolean,
): { from: string; to: string } {
  const to = interval === '1D' && !sevenDay ? lastWeekday(r.to) : periodKey(r.to, interval);
  const snapped = { from: periodKey(r.from, interval), to };

  return snapped.from < snapped.to ? snapped : r;
}

// 周六 / 周日退到当周周五,工作日原样
function lastWeekday(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const back = { 0: 2, 6: 1 }[d.getUTCDay()] ?? 0;

  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 按文档顺序(第 0 格起、格内按图层顺序)逐条落位。按格升序处理可保证下标不乱:
 * 已处理的格都装着自己的目标图层,不会因为有图层被移走而变空被 lw-charts 自动删掉;
 * 被移空自动删掉的只可能是后面的格,不影响已落位的下标。目标格不存在时 lw-charts 会新建。
 */
function reconcile(chart: IChartApi, series: LayerSeries, fed: Map<string, Fed>, doc: ChartDoc) {
  const wanted = new Set(doc.panes.flatMap((p) => p.layers.map((l) => l.id)));
  const fitTargets = new Set(doc.panes.flatMap((p) => p.layers.flatMap((l) => (l.fit ? [l.fit.target] : []))));

  [...series.entries()]
    .filter(([id]) => !wanted.has(id))
    .forEach(([id, s]) => {
      chart.removeSeries(s);
      series.delete(id);
      fed.delete(id);
    });

  doc.panes.forEach((pane, paneIndex) => {
    pane.layers.forEach((layer) => {
      const opts = seriesOptions(layer, pane, fitTargets);
      const existing = series.get(layer.id);
      // 折线 ↔ 柱子是两种 series,换画法只能删了重建(数据由数据 effect 重灌)
      const wantType = KINDS[drawnKind(layer)].def.type;
      // fed 不删:画法不同数据 effect 本来就会重灌;删了会被当成「数据第一次到位」,把用户调好的横轴缩放冲掉
      if (existing && existing.seriesType() !== wantType) chart.removeSeries(existing);
      if (!existing || existing.seriesType() !== wantType) {
        series.set(layer.id, createLayerSeries(chart, layer, opts, paneIndex));
        return;
      }
      if (existing.getPane().paneIndex() !== paneIndex) existing.moveToPane(paneIndex);
      existing.applyOptions(opts);
      if (isMarkLayer(layer)) fullHeightScale(existing);
      if (isVolumePlot(layer)) volumeStripScale(existing);
    });

    // 层次同 TradingView:卡片列表最上面那条画在最上层(lw-charts 里序号越大越靠上)。
    // 标记图层(背景色带、竖线)和成交量指标的柱子一律压在线下面;指标的子线一律压在普通线 / 蜡烛上面(均线从 K 线实体前面过,
    // 同旧期权页与 TradingView;布林带填色是挂在线上的 bottom 图元,照旧在最底下)。从底层往上逐个归位
    const below = (l: Layer) => isMarkLayer(l) || isVolumePlot(l);
    const marks = pane.layers.filter(below).toReversed();
    const lines = pane.layers.filter((l) => !below(l) && !isPlotLayer(l)).toReversed();
    const plots = pane.layers.filter((l) => !below(l) && isPlotLayer(l)).toReversed();
    [...marks, ...lines, ...plots].forEach((layer, order) => {
      const s = series.get(layer.id);
      if (s && s.seriesOrder() !== order) s.setSeriesOrder(order);
    });
  });

  // 左轴只能整图开关:只要有一格挂左轴就打开,没用左轴的格会留一条空的左轴。
  // 试过逐格 pane.priceScale('left').applyOptions({ visible }):轴宽会被算成 0、刻度画不出来(lw-charts 5.2 实测)。
  const anyLeft = doc.panes.some((p) => p.scales.some((s) => s.side === 'left'));
  chart.applyOptions({ leftPriceScale: { visible: anyLeft } });

  const panes = chart.panes();
  doc.panes.forEach((pane, i) => {
    const api = panes[i];
    if (!api) return;
    if (Math.abs(api.getStretchFactor() - pane.stretch) > STRETCH_EPS) api.setStretchFactor(pane.stretch);
  });
}
