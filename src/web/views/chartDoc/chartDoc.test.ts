import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_MARGINS,
  EMPTY_DOC,
  addLayer,
  applyLayerFit,
  clearLayerFit,
  setLayerHidden,
  setLayerRender,
  liveScaleIds,
  isMarkLayer,
  setLayerShift,
  setScaleInvert,
  setScaleMode,
  setScaleShow,
  scaleMode,
  moveLayer,
  nextColor,
  nextId,
  normalize,
  parseChartDoc,
  setDocMargins,
  setDocTitle,
  removeLayer,
  removeSeries,
  setLayerCalc,
  setLayerColor,
  setLayerScale,
  setStretches,
  type ChartDoc,
  type Layer,
  addIndicator,
  hasIndicator,
  removeIndicator,
  setIndicatorInput,
  setPlotHidden,
  findLayer,
  addDrawing,
  allDrawings,
  clearDrawings,
  removeDrawing,
  updateDrawing,
} from './chartDoc';

function seriesOf(l: Layer) {
  return l.series;
}

function twoOnMain() {
  return addLayer(addLayer(EMPTY_DOC, 'SPY', '#111111'), 'vix', '#222222');
}

describe('addLayer', () => {
  test('空图新建主格(stretch 2、右轴)', () => {
    const d = addLayer(EMPTY_DOC, 'SPY', '#111111');
    expect(d).toEqual({
      v: 1,
      panes: [
        {
          id: 'p1',
          stretch: 2,
          scales: [{ id: 'right', side: 'right' }],
          layers: [{ id: 'l1', series: 'SPY', scale: 'right', color: '#111111' }],
        },
      ],
    });
  });

  test('有格时加到第 0 格', () => {
    const d = moveLayer(twoOnMain(), 'l2', 'new');
    const e = addLayer(d, 'dgs10', '#333333');
    expect(e.panes[0].layers.map(seriesOf)).toEqual(['SPY', 'dgs10']);
    expect(e.panes[1].layers.map(seriesOf)).toEqual(['vix']);
  });
});

describe('moveLayer', () => {
  test('新开一格追加在最下面,stretch 1,带走右轴', () => {
    const d = moveLayer(twoOnMain(), 'l2', 'new');
    expect(d.panes).toHaveLength(2);
    expect(d.panes[1]).toEqual({
      id: 'p2',
      stretch: 1,
      scales: [{ id: 'right', side: 'right' }],
      layers: [{ id: 'l2', series: 'vix', scale: 'right', color: '#222222' }],
    });
  });

  test('移走唯一图层 → 空格自动消失,编号收拢', () => {
    const d = moveLayer(moveLayer(twoOnMain(), 'l2', 'new'), 'l1', 'p2');
    expect(d.panes.map((p) => p.id)).toEqual(['p2']);
    expect(d.panes[0].layers.map((l) => l.id)).toEqual(['l2', 'l1']);
    // 两条都挂右轴:目标格不出现重复的 right
    expect(d.panes[0].scales).toEqual([{ id: 'right', side: 'right' }]);
  });

  test('独立轴不跨格共享:目标格新开一根', () => {
    const base = setLayerScale(moveLayer(twoOnMain(), 'l2', 'new'), 'l1', 'newOverlay');
    expect(base.panes[0].scales).toEqual([{ id: 's1', side: 'overlay' }]);
    const d = moveLayer(base, 'l1', 'p2');
    expect(d.panes).toHaveLength(1);
    const l1 = d.panes[0].layers.find((l) => l.id === 'l1')!;
    expect(l1.scale).toBe('s2');
    expect(d.panes[0].scales).toContainEqual({ id: 's2', side: 'overlay' });
  });

  test('同格调顺序:插到指定图层前面;不给 before = 挪到末尾', () => {
    const d = addLayer(twoOnMain(), 'dgs10', '#333333'); // l1 l2 l3
    const order = (x: ChartDoc) => x.panes[0].layers.map((l) => l.id);
    expect(order(moveLayer(d, 'l3', 'p1', 'l1'))).toEqual(['l3', 'l1', 'l2']);
    expect(order(moveLayer(d, 'l1', 'p1'))).toEqual(['l2', 'l3', 'l1']);
    // 原地不动(插到自己后面那条之前 = 原位置)返回原引用
    expect(moveLayer(d, 'l1', 'p1', 'l2')).toBe(d);
    expect(moveLayer(d, 'l1', 'p1', 'l1')).toBe(d);
  });

  test('目标格不存在 → 原样返回,不丢图层', () => {
    const d = twoOnMain();
    expect(moveLayer(d, 'l1', 'p9')).toBe(d);
  });

  test('跨格插到指定图层前面', () => {
    const d = moveLayer(addLayer(twoOnMain(), 'dgs10', '#333333'), 'l2', 'new'); // p1: l1 l3 / p2: l2
    const e = moveLayer(d, 'l3', 'p2', 'l2');
    expect(e.panes[1].layers.map((l) => l.id)).toEqual(['l3', 'l2']);
  });
});

describe('setLayerScale', () => {
  test('换到左轴;右轴没人用了被回收', () => {
    const d = setLayerScale(addLayer(EMPTY_DOC, 'SPY', '#111111'), 'l1', 'left');
    expect(d.panes[0].scales).toEqual([{ id: 'left', side: 'left' }]);
  });

  test('两条图层可共用同一根独立轴', () => {
    const a = setLayerScale(twoOnMain(), 'l1', 'newOverlay');
    const b = setLayerScale(a, 'l2', { overlay: 's1' });
    expect(b.panes[0].layers.map((l) => l.scale)).toEqual(['s1', 's1']);
    expect(b.panes[0].scales).toEqual([{ id: 's1', side: 'overlay' }]);
  });
});

describe('removeLayer / setLayerColor / setStretches', () => {
  test('removeSeries 拿掉该序列在所有格里的图层', () => {
    const d = addLayer(moveLayer(twoOnMain(), 'l2', 'new'), 'vix', '#333333');
    const e = removeSeries(d, 'vix');
    expect(e.panes.flatMap((p) => p.layers.map(seriesOf))).toEqual(['SPY']);
    expect(e.panes).toHaveLength(1);
  });

  test('删光 → panes 为空', () => {
    expect(removeLayer(removeLayer(twoOnMain(), 'l1'), 'l2')).toEqual(EMPTY_DOC);
  });

  test('改色只动目标图层', () => {
    const d = setLayerColor(twoOnMain(), 'l2', '#ff0000');
    expect(d.panes[0].layers.map((l) => l.color)).toEqual(['#111111', '#ff0000']);
  });

  test('高度比例:长度不符不动、相同返回原引用', () => {
    const d = moveLayer(twoOnMain(), 'l2', 'new');
    expect(setStretches(d, [1])).toBe(d);
    expect(setStretches(d, [2, 1])).toBe(d);
    expect(setStretches(d, [1.5, 0.5]).panes.map((p) => p.stretch)).toEqual([1.5, 0.5]);
  });
});

describe('nextId / nextColor', () => {
  test('按现存最大号 +1', () => {
    const d = removeLayer(twoOnMain(), 'l2');
    expect(nextId(d, 'l')).toBe('l2'); // 删掉的恰是最大号 → 复用
    const e = addLayer(twoOnMain(), 'x', '#000000');
    expect(nextId(e, 'l')).toBe('l4');
  });

  test('优先取没用过的颜色', () => {
    expect(nextColor(twoOnMain(), ['#111111', '#222222', '#333333'])).toBe('#333333');
    expect(nextColor(twoOnMain(), ['#111111', '#222222'])).toBe('#111111');
  });
});

describe('normalize / parseChartDoc', () => {
  test('引用不存在的独立轴退回右轴;补上未声明的内置轴', () => {
    const raw: ChartDoc = {
      v: 1,
      panes: [{ id: 'p1', stretch: 1, scales: [], layers: [{ id: 'l1', series: 'SPY', scale: 's9', color: '#000' }] }],
    };
    expect(normalize(raw).panes[0]).toMatchObject({
      scales: [{ id: 'right', side: 'right' }],
      layers: [{ scale: 'right' }],
    });
  });

  test('往返:序列化后能原样解析回来', () => {
    const d = setLayerScale(moveLayer(twoOnMain(), 'l2', 'new'), 'l1', 'newOverlay');
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  test('标题:往返保留、改编辑不丢;去空白、清空删字段、没变返回原文档;不是字符串 → null', () => {
    const d = setDocTitle(twoOnMain(), '  SPX 对数回归  ');
    expect(d.title).toBe('SPX 对数回归');
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(normalize(d).title).toBe('SPX 对数回归');
    expect(setDocTitle(d, 'SPX 对数回归 ')).toBe(d);
    expect('title' in setDocTitle(d, ' ')).toBe(false);
    expect(parseChartDoc({ ...d, title: 1 })).toBeNull();
  });

  test('留白:往返保留、normalize 不丢;取整夹到 0~25、等于默认删字段、没变返回原文档;不合法只丢这一项', () => {
    const d = setDocMargins(twoOnMain(), { top: 0, bottom: 30.4 });
    expect(d.margins).toEqual({ top: 0, bottom: 25 });
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(normalize(d).margins).toEqual({ top: 0, bottom: 25 });
    expect(setDocMargins(d, { top: 0.2, bottom: 25 })).toBe(d);
    expect('margins' in setDocMargins(d, DEFAULT_MARGINS)).toBe(false);
    const bad = parseChartDoc({ ...d, margins: { top: 26, bottom: 8 } });
    expect(bad).not.toBeNull();
    expect(bad && 'margins' in bad).toBe(false);
    expect(parseChartDoc({ ...d, margins: DEFAULT_MARGINS })).toEqual(setDocMargins(d, DEFAULT_MARGINS));
  });

  test('id 冲突或保留轴 id 与 side 不符 → null', () => {
    const layer = (id: string) => ({ id, series: 'SPY', scale: 'right', color: '#000000' });
    const pane = (id: string, layers: unknown[], scales: unknown[] = [{ id: 'right', side: 'right' }]) => ({
      id,
      stretch: 1,
      scales,
      layers,
    });
    // 图层 id 跨格重复
    expect(parseChartDoc({ v: 1, panes: [pane('p1', [layer('l1')]), pane('p2', [layer('l1')])] })).toBeNull();
    // 格 id 重复
    expect(parseChartDoc({ v: 1, panes: [pane('p1', [layer('l1')]), pane('p1', [layer('l2')])] })).toBeNull();
    // 保留 id 配错 side / 独立轴占用保留名
    expect(parseChartDoc({ v: 1, panes: [pane('p1', [layer('l1')], [{ id: 'left', side: 'overlay' }])] })).toBeNull();
    expect(parseChartDoc({ v: 1, panes: [pane('p1', [layer('l1')], [{ id: 's1', side: 'left' }])] })).toBeNull();
    // 格 id 占用保留字 'new'
    expect(parseChartDoc({ v: 1, panes: [pane('new', [layer('l1')])] })).toBeNull();
    // 每格各有一根 right 是合法的
    expect(parseChartDoc({ v: 1, panes: [pane('p1', [layer('l1')]), pane('p2', [layer('l2')])] })).not.toBeNull();
  });

  test('坏颜色 / 非有限高度 → null;多余字段被丢掉', () => {
    const base = (layer: Record<string, unknown>, stretch = 1) => ({
      v: 1,
      panes: [{ id: 'p1', stretch, scales: [{ id: 'right', side: 'right' }], layers: [layer] }],
    });
    const ok = { id: 'l1', series: 'SPY', scale: 'right', color: '#3987e5' };
    expect(parseChartDoc(base({ ...ok, color: 'red' }))).toBeNull();
    expect(parseChartDoc(base(ok, Number.POSITIVE_INFINITY))).toBeNull();
    const parsed = parseChartDoc(base({ ...ok, data: [1, 2, 3] }));
    expect(parsed?.panes[0].layers[0]).toEqual(ok);
  });

  test('结构不对返回 null', () => {
    expect(parseChartDoc(null)).toBeNull();
    expect(parseChartDoc({ v: 2, panes: [] })).toBeNull();
    expect(parseChartDoc({ v: 1, panes: [{ id: 'p1', stretch: 0, scales: [], layers: [] }] })).toBeNull();
    expect(
      parseChartDoc({ v: 1, panes: [{ id: 'p1', stretch: 1, scales: [{ id: 'x', side: 'top' }], layers: [] }] }),
    ).toBeNull();
  });
});

describe('平移 / 倒轴', () => {
  test('setLayerShift:取整、截上限、0 删字段、不变返回原引用', () => {
    const d = twoOnMain();
    const e = setLayerShift(d, 'l2', 84.4);
    expect(e.panes[0].layers[1]).toMatchObject({ shift: 84 });
    expect(setLayerShift(e, 'l2', 84)).toBe(e);
    expect(setLayerShift(e, 'l2', 99999).panes[0].layers[1]).toMatchObject({ shift: 3650 });
    expect('shift' in setLayerShift(e, 'l2', 0).panes[0].layers[1]).toBe(false);
  });

  test('画法:signed / events 往返解析保留,setLayerRender 设回折线删字段;addLayer 可带画法', () => {
    const d = setLayerRender(twoOnMain(), 'l2', { kind: 'signed' });
    expect(d.panes[0].layers[1].render).toEqual({ kind: 'signed' });
    expect(setLayerRender(d, 'l2', { kind: 'signed' })).toBe(d);
    expect('render' in setLayerRender(d, 'l2', undefined).panes[0].layers[1]).toBe(false);
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);

    const candle = setLayerRender(twoOnMain(), 'l1', { kind: 'candle' });
    expect(parseChartDoc(JSON.parse(JSON.stringify(candle)))).toEqual(candle);
    // 蜡烛图层改成计算图层:没有 K 线了,画法退回折线
    expect('render' in setLayerCalc(candle, 'l1', { op: '-', series: 'vix' }).panes[0].layers[0]).toBe(false);
    // 自定义图例名是按改之前的序列写的:换了计算就去掉,图例回到「A − B」现拼的名字
    const titled = {
      ...twoOnMain(),
      panes: twoOnMain().panes.map((p) => ({ ...p, layers: p.layers.map((l) => ({ ...l, title: '美债 10Y(左轴)' })) })),
    };
    expect('title' in setLayerCalc(titled, 'l1', { op: '-', series: 'vix' }).panes[0].layers[0]).toBe(false);
    expect(setLayerCalc(titled, 'l1', { op: '-', series: 'vix' }).panes[0].layers[1].title).toBe('美债 10Y(左轴)');

    const bg = setLayerRender(twoOnMain(), 'l2', { kind: 'background' });
    expect(parseChartDoc(JSON.parse(JSON.stringify(bg)))).toEqual(bg);
    expect(isMarkLayer(bg.panes[0].layers[1])).toBe(true);

    const op = setLayerRender(twoOnMain(), 'l2', { kind: 'events', opacity: 0.35 });
    expect(parseChartDoc(JSON.parse(JSON.stringify(op)))).toEqual(op);

    const e = addLayer(twoOnMain(), 'coreCpiRelease', '#333333', { kind: 'events' });
    expect(e.panes[0].layers[2]).toMatchObject({ series: 'coreCpiRelease', render: { kind: 'events' } });
    expect(parseChartDoc(JSON.parse(JSON.stringify(e)))).toEqual(e);
  });

  test('liveScaleIds:竖线占的独立轴 lw-charts 里没有,不列(对它调 priceScale 会抛)', () => {
    const d = addLayer(twoOnMain(), 'coreCpiRelease', '#333333', { kind: 'events' });
    const withOverlay = { ...d.panes[0], scales: [...d.panes[0].scales, { id: 's9', side: 'overlay' as const }] };
    withOverlay.layers = withOverlay.layers.map((l) => (l.series === 'coreCpiRelease' ? { ...l, scale: 's9' } : l));
    expect(liveScaleIds(withOverlay)).toEqual(['right']);
  });

  test('setLayerHidden:显示删字段、不变返回原引用、往返解析保留;hidden 只认 true', () => {
    const d = setLayerHidden(twoOnMain(), 'l2', true);
    expect(d.panes[0].layers[1]).toMatchObject({ hidden: true });
    expect(setLayerHidden(d, 'l2', true)).toBe(d);
    expect('hidden' in setLayerHidden(d, 'l2', false).panes[0].layers[1]).toBe(false);
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);

    const raw = JSON.parse(JSON.stringify(d));
    raw.panes[0].layers[1].hidden = false;
    expect(parseChartDoc(raw)).toBeNull();
  });

  test('setScaleMode 与倒轴互不影响,往返解析保留', () => {
    const d = setScaleMode(setScaleInvert(twoOnMain(), 'p1', 'right', true), 'p1', 'right', 'log');
    expect(d.panes[0].scales).toEqual([{ id: 'right', side: 'right', invert: true, log: true }]);
    expect(setScaleMode(d, 'p1', 'right', 'normal').panes[0].scales).toEqual([
      { id: 'right', side: 'right', invert: true },
    ]);
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  test('坐标模式三选一:切到百分比会清掉对数;导入时同开两个就拒收', () => {
    const d = setScaleMode(setScaleMode(twoOnMain(), 'p1', 'right', 'log'), 'p1', 'right', 'percent');
    expect(d.panes[0].scales).toEqual([{ id: 'right', side: 'right', percent: true }]);
    expect(scaleMode(d.panes[0].scales[0])).toBe('percent');
    expect(scaleMode(undefined)).toBe('normal');
    // 值没变原样返回(点已勾着的选项不多记一步撤销)
    expect(setScaleMode(d, 'p1', 'right', 'percent')).toBe(d);
    expect(setScaleInvert(d, 'p1', 'right', false)).toBe(d);
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
    const both = JSON.parse(JSON.stringify(d));
    both.panes[0].scales[0].log = true;
    expect(parseChartDoc(both)).toBeNull();
  });

  test('轴的范围框:往返解析保留;须是两个有限数,上限框 lo < hi、下限框 lo ≤ hi', () => {
    const doc = (sc: object) => ({
      v: 1,
      panes: [
        {
          id: 'p1',
          stretch: 1,
          scales: [{ id: 'right', side: 'right', ...sc }],
          layers: [{ id: 'l1', series: 'vix', scale: 'right', color: '#111111' }],
        },
      ],
    });
    const ok = doc({ clampVisibleTo: [-5, 15], expandVisibleTo: [1, 19] });
    expect(parseChartDoc(ok)).toEqual(ok as ChartDoc);
    expect(parseChartDoc(doc({ clampVisibleTo: [15, -5] }))).toBeNull();
    expect(parseChartDoc(doc({ clampVisibleTo: [3, 3] }))).toBeNull();
    expect(parseChartDoc(doc({ expandVisibleTo: [0, 0] }))).not.toBeNull();
    expect(parseChartDoc(doc({ expandVisibleTo: [1] }))).toBeNull();
    expect(parseChartDoc(doc({ expandVisibleTo: [1, null] }))).toBeNull();
  });

  test('setScaleInvert 作用于整根轴;关掉时删字段', () => {
    const d = setScaleInvert(twoOnMain(), 'p1', 'right', true);
    expect(d.panes[0].scales).toEqual([{ id: 'right', side: 'right', invert: true }]);
    expect(setScaleInvert(d, 'p1', 'right', false).panes[0].scales).toEqual([{ id: 'right', side: 'right' }]);
  });
});

describe('叠加', () => {
  test('applyLayerFit:挪进目标格、挂目标对面的内置轴并按需倒轴', () => {
    const base = setLayerScale(moveLayer(twoOnMain(), 'l2', 'new'), 'l1', 'left'); // p1: l1(左轴) / p2: l2
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const d = applyLayerFit(base, 'l2', fit, true);
    expect(d.panes).toHaveLength(1);
    expect(d.panes[0].layers.map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(d.panes[0].layers[1]).toMatchObject({ fit, scale: 'right' });
    expect(d.panes[0].scales).toContainEqual({ id: 'right', side: 'right', invert: true });
    expect(d.panes[0].scales).toContainEqual({ id: 'left', side: 'left' });
  });

  test('applyLayerFit:两侧内置轴都被别的线占了 → 开独立轴', () => {
    const base = setLayerScale(addLayer(twoOnMain(), 'dgs10', '#333333'), 'l3', 'left'); // l1 右 / l2 右 / l3 左
    const d = applyLayerFit(
      base,
      'l2',
      { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 },
      false,
    );
    expect(d.panes[0].layers.find((l) => l.id === 'l2')).toMatchObject({ scale: 's1' });
    expect(d.panes[0].scales).toContainEqual({ id: 's1', side: 'overlay' });
  });

  test('叠加关系被破坏就自动解除:A 挪到别格', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const d = applyLayerFit(twoOnMain(), 'l2', fit, true); // l1 右轴 / l2 左轴(叠加)
    const moved = moveLayer(d, 'l1', 'new');
    expect(moved.panes.flatMap((p) => p.layers).find((l) => l.id === 'l2')?.fit).toBeUndefined();
  });

  test('别的线不能挂上 B 的轴:换轴被拒,加线 / 挪线进来改开独立轴', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    // A 挂左轴 → B 叠加后挂右轴(新加的线默认也去右轴)
    const d = applyLayerFit(setLayerScale(twoOnMain(), 'l1', 'left'), 'l2', fit, true);
    expect(d.panes[0].layers.find((l) => l.id === 'l2')).toMatchObject({ scale: 'right' });

    const added = addLayer(d, 'dgs10', '#333333');
    expect(added.panes[0].layers.find((l) => l.id === 'l2')?.fit).toEqual(fit);
    const l3 = added.panes[0].layers.find((l) => l.id === 'l3')!;
    expect(added.panes[0].scales.find((sc) => sc.id === l3.scale)?.side).toBe('overlay');
    expect(setLayerScale(added, 'l3', 'right')).toBe(added);

    const elsewhere = moveLayer(addLayer(d, 'dgs10', '#333333'), 'l3', 'new'); // l3 去新格后改挂右轴,再挪回来
    const back = moveLayer(setLayerScale(elsewhere, 'l3', 'right'), 'l3', 'p1');
    expect(back.panes[0].layers.find((l) => l.id === 'l2')?.fit).toEqual(fit);
    expect(back.panes[0].layers.find((l) => l.id === 'l3')?.scale).not.toBe('right');
  });

  test('applyLayerFit:B 原来那根轴的对数 / 百分比会被关掉(B 轴按线性比例跟 A 走)', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: 2, r: 0.9 };
    const base = setScaleMode(setLayerScale(twoOnMain(), 'l2', 'left'), 'p1', 'left', 'percent');
    const d = applyLayerFit(base, 'l2', fit, false);
    expect(d.panes[0].scales.find((sc) => sc.id === 'left')).toEqual({ id: 'left', side: 'left' });
  });

  test('已是别人换算目标的图层不能再换算(否则那条线的换算会被静默冲掉)', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const d = applyLayerFit(addLayer(twoOnMain(), 'dgs10', '#333333'), 'l2', fit, false);
    expect(applyLayerFit(d, 'l1', { ...fit, target: 'l3' }, false)).toBe(d);
  });

  test('取消叠加 / 删掉换算目标 → B 留在原来的轴,倒轴也不动', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const d = applyLayerFit(twoOnMain(), 'l2', fit, true);
    expect(d.panes[0].layers[1]).toMatchObject({ scale: 'left' });
    const c = clearLayerFit(d, 'l2');
    expect(c.panes).toHaveLength(1);
    expect(c.panes[0].layers[1]).toMatchObject({ id: 'l2', scale: 'left' });
    expect(c.panes[0].scales).toContainEqual({ id: 'left', side: 'left', invert: true });
    expect(c.panes[0].scales.some((sc) => sc.side === 'overlay')).toBe(false);
    expect('fit' in c.panes[0].layers[1]).toBe(false);
    const e = removeLayer(d, 'l1');
    expect(e.panes).toHaveLength(1);
    expect(e.panes[0].layers[0]).toMatchObject({ id: 'l2', scale: 'left' });
    expect('fit' in e.panes[0].layers[0]).toBe(false);
  });

  test('叠加关系失效时 B 和别的线共轴 → 改挂独立轴', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: 2, r: 0.9 };
    const d = applyLayerFit(twoOnMain(), 'l2', fit, false);
    // 导入一份 A、B 同挂左轴的文档(界面上做不出来),normalize 会解除叠加并把 B 挪走
    const bad = JSON.parse(JSON.stringify(d));
    bad.panes[0].layers[0].scale = 'left';
    const n = parseChartDoc(bad);
    expect(n).not.toBeNull();
    const l2 = n!.panes[0].layers.find((l) => l.id === 'l2')!;
    expect('fit' in l2).toBe(false);
    expect(n!.panes[0].scales.find((sc) => sc.id === l2.scale)?.side).toBe('overlay');
  });

  test('parseChartDoc 拒绝不存在的日期、旧版的派生层', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const d = applyLayerFit(twoOnMain(), 'l2', fit, false);
    const badDate = JSON.parse(JSON.stringify(d));
    badDate.panes[0].layers[1].fit.end = '2021-99-01';
    expect(parseChartDoc(badDate)).toBeNull();

    // 滚动相关性层已删:旧 JSON 里带 study 的图层不认
    const study = JSON.parse(JSON.stringify(twoOnMain()));
    study.panes.push({
      id: 'p9',
      stretch: 1,
      scales: [{ id: 'right', side: 'right' }],
      layers: [{ id: 'l9', scale: 'right', color: '#ffffff', study: { kind: 'corr', a: 'l1', b: 'l2' } }],
    });
    expect(parseChartDoc(study)).toBeNull();
  });

  test('先开对数再开倒轴:复制出去再导入,JSON 文本原样不变', () => {
    const d = setScaleInvert(setScaleMode(twoOnMain(), 'p1', 'right', 'log'), 'p1', 'right', true);
    const text = JSON.stringify(d);
    expect(JSON.stringify(parseChartDoc(JSON.parse(text)))).toBe(text);
  });

  test('叠加后改偏移再重新叠加:复制出去再导入,JSON 文本原样不变', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const once = applyLayerFit(setLayerShift(twoOnMain(), 'l2', 3), 'l2', fit, true);
    const again = applyLayerFit(setLayerShift(once, 'l2', 7), 'l2', { ...fit, end: '2022-06-30' }, true);
    const text = JSON.stringify(again, null, 2);
    expect(JSON.stringify(parseChartDoc(JSON.parse(text)), null, 2)).toBe(text);
  });

  test('导入时叠加的线引用了没声明的轴:退回右轴后与 A 共轴 → 叠加解除,且再导入一次结果不变', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const raw = {
      v: 1,
      panes: [
        {
          id: 'p1',
          stretch: 2,
          scales: [{ id: 'right', side: 'right' }],
          layers: [
            { id: 'l1', series: 'SPY', scale: 'right', color: '#111111' },
            { id: 'l2', series: 'vix', scale: 's9', color: '#222222', fit },
          ],
        },
      ],
    };
    const once = parseChartDoc(raw)!;
    expect(once.panes[0].layers.find((l) => l.id === 'l2')?.fit).toBeUndefined();
    const text = JSON.stringify(once);
    expect(JSON.stringify(parseChartDoc(JSON.parse(text)))).toBe(text);
  });

  test('parseChartDoc 往返带平移 / 倒轴 / 叠加的文档', () => {
    const fit = { target: 'l1', start: '2018-01-01', end: '2021-12-31', alpha: 1, beta: -2, r: -0.9 };
    const d = setScaleInvert(setLayerShift(applyLayerFit(twoOnMain(), 'l2', fit, true), 'l2', 63), 'p1', 'right', true);
    expect(parseChartDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
    // 坏参数被拦
    const bad = JSON.parse(JSON.stringify(d));
    bad.panes[0].layers[1].shift = 99999;
    expect(parseChartDoc(bad)).toBeNull();
  });
});

describe('固定面板用的可选字段', () => {
  const base = (layerPatch: object, panePatch: object = {}) => ({
    v: 1,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [{ id: 'l1', series: 'vix', scale: 'right', color: '#111111', ...layerPatch }],
        ...panePatch,
      },
    ],
  });

  test('合法值原样保留', () => {
    const ok = base(
      {
        title: 'VIX',
        render: { kind: 'line', baseline: 0, step: true },
        refLines: [{ price: 4, title: '临界 4', color: '#ef4444' }],
        percentile: { riskTail: 'high', since: '2000-01-01' },
      },
      { desc: '说明' },
    );
    expect(parseChartDoc(ok)).toEqual(ok as ChartDoc);
    // 旧版存档带格子短名 label(已删的字段):照样载入,字段丢掉
    expect(parseChartDoc(base({}, { label: 'VIX' }))?.panes[0]).not.toHaveProperty('label');
  });

  test.each([
    ['render.kind 不认识', { render: { kind: 'ohlc-bars' } }],
    ['竖线透明度须在 (0, 1]', { render: { kind: 'events', opacity: 0 } }],
    ['竖线透明度不能大于 1', { render: { kind: 'events', opacity: 1.5 } }],
    ['step 只能是 true', { render: { kind: 'line', step: false } }],
    ['参考线颜色须 #rrggbb', { refLines: [{ price: 1, title: 'x', color: 'red' }] }],
    ['参考线缺价位', { refLines: [{ title: 'x' }] }],
    ['riskTail 只有 low / high', { percentile: { riskTail: 'mid' } }],
    ['since 须是真日期', { percentile: { since: '2026-13-01' } }],
    ['title 不能是空串', { title: '' }],
  ])('图层:%s → 拒收', (_, patch) => {
    expect(parseChartDoc(base(patch))).toBeNull();
  });

  test.each([['desc 须是字符串', { desc: 1 }]])('格:%s → 拒收', (_, patch) => {
    expect(parseChartDoc(base({}, patch))).toBeNull();
  });
});

describe('计算图层(calc)', () => {
  const withCalc = () => setLayerCalc(twoOnMain(), 'l1', { op: '-', series: 'ust2y' });

  test('设上 / 改运算 / 去掉;字段顺序固定,导出再导入原样不变', () => {
    const doc = withCalc();
    expect(doc.panes[0].layers[0].calc).toEqual({ op: '-', series: 'ust2y' });
    expect(Object.keys(doc.panes[0].layers[0]).slice(0, 3)).toEqual(['id', 'series', 'calc']);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    expect(setLayerCalc(doc, 'l1', { op: '/', series: 'ust2y' }).panes[0].layers[0].calc?.op).toBe('/');
    expect(setLayerCalc(doc, 'l1', undefined).panes[0].layers[0].calc).toBeUndefined();
    expect(setLayerCalc(doc, 'l1', { op: '-', series: 'ust2y' })).toBe(doc);
  });

  test('序列 id 带 | @ # 的拒收(取数请求键靠它们分段)', () => {
    const raw = JSON.parse(JSON.stringify(withCalc()));
    raw.panes[0].layers[0].series = 'dgs10|-|vix';
    expect(parseChartDoc(raw)).toBeNull();
  });

  test('搜索框取消勾选 A 只删普通图层,不连带删 A − B', () => {
    const doc = withCalc();
    const both = addLayer(doc, 'SPY', '#333333');
    expect(removeSeries(both, 'SPY').panes[0].layers.map((l) => l.id)).toEqual(['l1', 'l2']);
  });

  test.each([
    ['运算不认识', { op: '*', series: 'ust2y' }],
    ['第二条序列为空', { op: '-', series: '' }],
    ['缺第二条序列', { op: '/' }],
    ['第二条序列 id 带请求键分隔符(会被误拆成平移)', { op: '-', series: 'ust2y@5' }],
  ])('%s → 拒收', (_, calc) => {
    const raw = JSON.parse(JSON.stringify(withCalc()));
    raw.panes[0].layers[0].calc = calc;
    expect(parseChartDoc(raw)).toBeNull();
  });
});

describe('指标图层', () => {
  const sc = [{ id: 'right', side: 'right' as const }];
  const base: ChartDoc = {
    v: 1,
    panes: [
      { id: 'p1', stretch: 2, scales: sc, layers: [{ id: 'l1', series: 'SPY', scale: 'right', color: '#3987e5' }] },
      { id: 'p2', stretch: 1, scales: sc, layers: [{ id: 'l2', series: 'vix', scale: 'right', color: '#e66767' }] },
    ],
  };

  test('叠加类(EMA / 布林带)放在源线同格同轴、紧跟其后;振荡类(MACD / RSI)在源线那格下方新开一格', () => {
    const ema = addIndicator(base, 'l1', 'ema');
    expect(ema.panes[0].layers.map((l) => [l.series, l.indicator?.id, l.scale])).toEqual([
      ['SPY', undefined, 'right'],
      ['SPY', 'ema', 'right'],
    ]);
    const rsiDoc = addIndicator(base, 'l1', 'rsi');
    expect(rsiDoc.panes.map((p) => p.layers.map((l) => l.indicator?.id ?? l.series))).toEqual([
      ['SPY'],
      ['rsi'],
      ['vix'],
    ]);
  });

  test('成交量柱不能加指标(周 / 月线求和,指标按期末算会对不上)', () => {
    const vol = setLayerRender(base, 'l1', { kind: 'volume' });
    expect(addIndicator(vol, 'l1', 'ema')).toBe(vol);
  });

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

  test('改一个参数不丢别的参数(第一版 setIndicatorPeriods 会丢 inputs;显隐的保留在按 plot 显隐那条测)', () => {
    const doc = addIndicator(base, 'l1', 'macd');
    // MACD 新开一格,按「带指标的那层」找 id
    const id = doc.panes.flatMap((p) => p.layers).find((x) => x.indicator)?.id ?? '';
    const a = setIndicatorInput(doc, id, 'fast', 5);
    const b = setIndicatorInput(a, id, 'slow', 30);
    expect(findLayer(b, id)?.layer.indicator).toEqual({ id: 'macd', inputs: { fast: 5, slow: 30 } });
  });

  test('值没变不改文档:点进输入框没改就失焦(缺省值不写成「改过」)、填回同样的值、重复设同一显隐,都不多一步撤销', () => {
    const doc = addIndicator(base, 'l1', 'macd');
    const id = doc.panes.flatMap((p) => p.layers).find((x) => x.indicator)?.id ?? '';
    expect(setIndicatorInput(doc, id, 'fast', 12)).toBe(doc);
    expect(setIndicatorInput(doc, id, 'fast', undefined)).toBe(doc);
    const five = setIndicatorInput(doc, id, 'fast', 5);
    expect(setIndicatorInput(five, id, 'fast', 5)).toBe(five);
    expect(setPlotHidden(doc, id, 'hist', false)).toBe(doc);
    const hid = setPlotHidden(doc, id, 'hist', true);
    expect(setPlotHidden(hid, id, 'hist', true)).toBe(hid);
  });

  test('7×24 图:「值没变」按实际显示的周期(默认那组 + 自动 365 年线)比,不按 schema 缺省值', () => {
    const doc = addIndicator(base, 'l1', 'ema');
    const id = doc.panes[0].layers[1].id;
    const shown = [5, 20, 50, 144, 169, 200, 365];
    // 原样提交显示的那组:没变,不写死(写死了会关掉年线只在日线画的规矩,周线冒出 365 周 EMA)
    expect(setIndicatorInput(doc, id, 'periods', shown, true)).toBe(doc);
    // 删掉 365:是改了,要写进去(和 schema 缺省值相同也照写)
    const no365 = setIndicatorInput(doc, id, 'periods', [5, 20, 50, 144, 169, 200], true);
    expect(findLayer(no365, id)?.layer.indicator).toEqual({
      id: 'ema',
      inputs: { periods: [5, 20, 50, 144, 169, 200] },
    });
    // 工作日图上照旧:缺省值就是显示的那组
    expect(setIndicatorInput(doc, id, 'periods', [5, 20, 50, 144, 169, 200], false)).toBe(doc);
  });

  test('改周期后单独藏的那条已不在了,hiddenPlots 跟着清掉(不然加回来时默认就是藏的,勾选框里还看不见)', () => {
    const doc = addIndicator(base, 'l1', 'ema');
    const id = doc.panes[0].layers[1].id;
    const hid = setPlotHidden(doc, id, 'ema20', true);
    const changed = setIndicatorInput(hid, id, 'periods', [5, 30]);
    expect(findLayer(changed, id)?.layer.indicator).toEqual({ id: 'ema', inputs: { periods: [5, 30] } });
    // 清回默认那组:7×24 图上会自动带 365 年线,藏着的 ema365 照留(这里不知道是不是 7×24,两种都算在)
    const custom = setPlotHidden(setIndicatorInput(doc, id, 'periods', [10]), id, 'ema365', true);
    const reset = setIndicatorInput(custom, id, 'periods', undefined);
    expect(findLayer(reset, id)?.layer.indicator).toEqual({ id: 'ema', hiddenPlots: ['ema365'] });
  });

  test('按 plot 显隐:写进 hiddenPlots,再显示就去掉;不动参数;改参数也不丢显隐;往返不变', () => {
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
    expect(findLayer(setIndicatorInput(hid, id, 'slow', 30), id)?.layer.indicator).toEqual({
      id: 'macd',
      inputs: { fast: 5, slow: 30 },
      hiddenPlots: ['hist'],
    });
  });

  test('JSON 校验:认识的指标 id、周期是 1~1000 的整数(最多 10 个);导出再导入原样不变', () => {
    const doc = addIndicator(addIndicator(base, 'l1', 'ema'), 'l1', 'macd');
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    const withInd = (indicator: unknown) => ({
      v: 1,
      panes: [
        {
          id: 'p1',
          stretch: 1,
          scales: sc,
          layers: [{ id: 'l1', series: 'SPY', scale: 'right', color: '#3987e5', indicator }],
        },
      ],
    });
    expect(parseChartDoc(withInd({ id: 'ema', periods: [5, 20] }))).not.toBeNull();
    // 旧存档(第二版前)把周期写在 indicator.periods:载入时并进 inputs.periods;inputs 里写了的优先
    expect(parseChartDoc(withInd({ id: 'ema', periods: [5, 20] }))?.panes[0].layers[0].indicator).toEqual({
      id: 'ema',
      inputs: { periods: [5, 20] },
    });
    expect(
      parseChartDoc(withInd({ id: 'ema', periods: [5], inputs: { periods: [9] } }))?.panes[0].layers[0].indicator,
    ).toEqual({ id: 'ema', inputs: { periods: [9] } });
    expect(parseChartDoc(withInd({ id: 'kdj' }))).toBeNull();
    expect(parseChartDoc(withInd({ id: 'ema', periods: [0] }))).toBeNull();
    expect(parseChartDoc(withInd({ id: 'ema', periods: [] }))).toBeNull();
    expect(parseChartDoc(withInd({ id: 'rsi', periods: [6.5] }))).toBeNull();
    // 重复周期会展开出同 id 的两条子线;布林带 / MACD 参数固定,不收 periods
    expect(parseChartDoc(withInd({ id: 'ema', periods: [5, 5] }))).toBeNull();
    expect(parseChartDoc(withInd({ id: 'bb', periods: [20] }))).toBeNull();
    const markWithInd = withInd({ id: 'ema' });
    (markWithInd.panes[0].layers[0] as Record<string, unknown>).render = { kind: 'events' };
    expect(parseChartDoc(markWithInd)).toBeNull();
  });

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
    expect(JSON.stringify(parseChartDoc(JSON.parse(JSON.stringify(ok))))).toBe(JSON.stringify(ok));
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
    // 整个字段写坏(不是对象)也只丢 inputs,图照常载入
    [3, null, [1], 'x'].forEach((inputs) => {
      expect(parsed({ id: 'attackDefense', inputs })).toEqual({ id: 'attackDefense' });
    });
  });

  test('叠加对比里被对齐的 B 腿:叠加类指标挂不上去(会拆掉叠加),振荡类照加;指标不再套指标', () => {
    const fit = { target: 'l1', start: '2026-01-01', end: '2026-06-01', alpha: 0, beta: 1, r: 0.9 };
    const withFit: ChartDoc = {
      v: 1,
      panes: [
        {
          id: 'p1',
          stretch: 2,
          scales: [...sc, { id: 's1', side: 'overlay' }],
          layers: [
            { id: 'l1', series: 'SPY', scale: 'right', color: '#3987e5' },
            { id: 'l2', series: 'vix', scale: 's1', color: '#e66767', fit },
          ],
        },
      ],
    };
    expect(addIndicator(withFit, 'l2', 'ema')).toBe(withFit);
    expect(findLayer(addIndicator(withFit, 'l2', 'rsi'), 'l2')?.layer.fit).toEqual(fit);
    expect(addIndicator(withFit, 'l2', 'rsi').panes).toHaveLength(2);
    // 跟着源线平移
    const shifted: ChartDoc = {
      ...base,
      panes: [{ ...base.panes[0], layers: [{ ...base.panes[0].layers[0], shift: 20 }] }, base.panes[1]],
    };
    expect(addIndicator(shifted, 'l1', 'ema').panes[0].layers[1].shift).toBe(20);
    const ema = addIndicator(base, 'l1', 'ema');
    expect(addIndicator(ema, ema.panes[0].layers[1].id, 'rsi')).toBe(ema);
    // 标记图层(竖线、色带)的值只是 0 / 1 标志:不加指标
    const marks: ChartDoc = {
      v: 1,
      panes: [
        {
          id: 'p1',
          stretch: 1,
          scales: sc,
          layers: [
            { id: 'l1', series: 'coreCpiRelease', scale: 'right', color: '#facc15', render: { kind: 'events' } },
          ],
        },
      ],
    };
    expect(addIndicator(marks, 'l1', 'rsi')).toBe(marks);
  });
});

describe('画线', () => {
  const base = addLayer(addLayer(EMPTY_DOC, 'vix', '#ff0000'), 'spy', '#00ff00');
  const vix = base.panes[0].layers[0].id;
  const trend = {
    id: 'd1',
    kind: 'trend' as const,
    a: { time: '2026-01-05', value: 15 },
    b: { time: '2026-02-02', value: 20 },
  };

  test('加到图层上,id 进 nextId 序列;JSON 往返无损', () => {
    const doc = addDrawing(base, vix, trend);
    expect(findLayer(doc, vix)?.layer.drawings).toEqual([trend]);
    expect(nextId(doc, 'd')).toBe('d2');
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });

  test('改 / 删 / 清空;删光了不留空数组', () => {
    const doc = addDrawing(addDrawing(base, vix, trend), vix, { id: 'd2', kind: 'vline', time: '2026-03-18' });
    const moved = updateDrawing(doc, { id: 'd2', kind: 'vline', time: '2026-03-18', paneOnly: true });
    expect(allDrawings(moved).map((e) => e.drawing)).toContainEqual({
      id: 'd2',
      kind: 'vline',
      time: '2026-03-18',
      paneOnly: true,
    });
    expect(allDrawings(removeDrawing(doc, 'd1')).map((e) => e.drawing.id)).toEqual(['d2']);
    expect(findLayer(clearDrawings(doc), vix)?.layer).not.toHaveProperty('drawings');
  });

  test('锁定:往返保留,非 true 整条丢掉;清空时可只留锁定的', () => {
    const locked = { ...trend, id: 'd3', locked: true as const };
    const doc = addDrawing(addDrawing(base, vix, trend), vix, locked);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    const raw = JSON.parse(JSON.stringify(doc));
    raw.panes[0].layers[0].drawings = [{ ...locked, locked: false }];
    expect(parseChartDoc(raw)).toEqual(base);

    expect(allDrawings(clearDrawings(doc, { keepLocked: true })).map((e) => e.drawing.id)).toEqual(['d3']);
    expect(allDrawings(clearDrawings(doc))).toEqual([]);
  });

  test('id 已被占用(画线或图层)就不加,免得存档载不回来', () => {
    const doc = addDrawing(base, vix, trend);
    expect(addDrawing(doc, vix, { id: 'd1', kind: 'hline', value: 1 })).toBe(doc);
    expect(addDrawing(doc, vix, { id: vix, kind: 'hline', value: 1 })).toBe(doc);
  });

  test('删图层连同它的画线;隐藏的线不能挂', () => {
    const doc = addDrawing(base, vix, trend);
    expect(allDrawings(removeLayer(doc, vix))).toEqual([]);
    expect(addDrawing(setLayerHidden(base, vix, true), vix, trend)).toEqual(setLayerHidden(base, vix, true));
  });

  test('校验:坏日期的画线丢掉那一条,画线 id 与图层重名整张拒收', () => {
    const doc = addDrawing(base, vix, trend);
    const bad = (d: unknown) => {
      const raw = JSON.parse(JSON.stringify(doc));
      raw.panes[0].layers[0].drawings = [d];
      const parsed = parseChartDoc(raw);
      // 坏画线只丢那一条:图照常载入、这一条不在;整张图拒收时是 null
      return parsed && allDrawings(parsed).length;
    };
    expect(bad({ ...trend, a: { time: '2026-02-30', value: 1 } })).toBe(0);
    expect(bad({ ...trend, id: vix })).toBeNull();
    expect(bad({ id: 'd9', kind: 'vline', time: '2026-01-05', paneOnly: false })).toBe(0);
    expect(bad({ id: 'd9', kind: 'hline', value: 3 })).toBe(1);
  });

  test('射线 / 水平射线:往返保留,缺点或坏点的丢掉', () => {
    const ray = { ...trend, id: 'd2', kind: 'ray' as const };
    const hray = { id: 'd3', kind: 'hray' as const, a: { time: '2026-03-02', value: 21.5 } };
    const doc = addDrawing(addDrawing(base, vix, ray), vix, hray);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    expect(allDrawings(doc).map((e) => e.drawing)).toEqual([ray, hray]);

    const bad = (d: unknown) => {
      const raw = JSON.parse(JSON.stringify(doc));
      raw.panes[0].layers[0].drawings = [d];
      const parsed = parseChartDoc(raw);
      // 坏画线只丢那一条:图照常载入、这一条不在;整张图拒收时是 null
      return parsed && allDrawings(parsed).length;
    };
    expect(bad({ id: 'd9', kind: 'ray', a: ray.a })).toBe(0);
    expect(bad({ id: 'd9', kind: 'hray', value: 3 })).toBe(0);
    expect(bad({ ...hray, a: { time: '2026-13-01', value: 1 } })).toBe(0);
  });

  test('文字:往返保留(含多行、加框),空文字 / box 非 true 的丢掉', () => {
    const text = {
      id: 'd5',
      kind: 'text' as const,
      a: { time: '2026-02-10', value: 25 },
      text: 'FOMC\n加息 25bp',
      box: true as const,
    };
    const doc = addDrawing(base, vix, text);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    const bad = (d: unknown) => {
      const raw = JSON.parse(JSON.stringify(doc));
      raw.panes[0].layers[0].drawings = [d];
      const parsed = parseChartDoc(raw);
      // 坏画线只丢那一条:图照常载入、这一条不在;整张图拒收时是 null
      return parsed && allDrawings(parsed).length;
    };
    expect(bad({ ...text, text: '   ' })).toBe(0);
    expect(bad({ ...text, box: false })).toBe(0);
  });

  test('标注气泡:尖 a、框 b、多行文字往返保留;空文字 / 缺 b 的丢掉,多余字段去掉', () => {
    const callout = {
      id: 'd6',
      kind: 'callout' as const,
      a: { time: '2026-02-10', value: 25 },
      b: { time: '2026-01-20', value: 30 },
      text: '这里见顶\n第二行',
    };
    const doc = addDrawing(base, vix, callout);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    const parse = (d: unknown) => {
      const raw = JSON.parse(JSON.stringify(doc));
      raw.panes[0].layers[0].drawings = [d];
      const parsed = parseChartDoc(raw);
      return parsed && allDrawings(parsed).map((e) => e.drawing);
    };
    expect(parse({ ...callout, text: ' \n ' })).toEqual([]);
    expect(parse({ ...callout, b: undefined })).toEqual([]);
    expect(parse({ ...callout, box: true })).toEqual([callout]);
  });

  test('矩形:对角两点往返保留(含向右延伸),缺 b / extend 非 true 的丢掉', () => {
    const rect = {
      id: 'd7',
      kind: 'rect' as const,
      a: { time: '2026-01-20', value: 30 },
      b: { time: '2026-02-10', value: 25 },
      extend: true as const,
    };
    const doc = addDrawing(base, vix, rect);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    const count = (d: unknown) => {
      const raw = JSON.parse(JSON.stringify(doc));
      raw.panes[0].layers[0].drawings = [d];
      const parsed = parseChartDoc(raw);
      return parsed && allDrawings(parsed).length;
    };
    expect(count({ ...rect, b: undefined })).toBe(0);
    expect(count({ ...rect, extend: false })).toBe(0);
  });

  test('回归通道:两点往返保留(只用日期,数值原样留着),缺 b 的丢掉', () => {
    const regression = {
      id: 'd8',
      kind: 'regression' as const,
      a: { time: '2026-01-20', value: 30 },
      b: { time: '2026-02-10', value: 25 },
    };
    const doc = addDrawing(base, vix, regression);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    const raw = JSON.parse(JSON.stringify(doc));
    raw.panes[0].layers[0].drawings = [{ ...regression, b: undefined }];
    expect(parseChartDoc(raw)).toEqual(base);

    // 向右延伸:true 往返保留,其它值整条丢掉(同矩形)
    const extended = addDrawing(base, vix, { ...regression, extend: true });
    expect(parseChartDoc(JSON.parse(JSON.stringify(extended)))).toEqual(extended);
    raw.panes[0].layers[0].drawings = [{ ...regression, extend: false }];
    expect(parseChartDoc(raw)).toEqual(base);

    // 对数拟合:同 extend,true 往返保留,其它值整条丢掉
    const logged = addDrawing(base, vix, { ...regression, log: true });
    expect(parseChartDoc(JSON.parse(JSON.stringify(logged)))).toEqual(logged);
    raw.panes[0].layers[0].drawings = [{ ...regression, log: 1 }];
    expect(parseChartDoc(raw)).toEqual(base);
  });

  test('画线样式:颜色 / 线型往返保留,改回默认(undefined)字段删掉,非法值整条丢掉', () => {
    const styled = { ...trend, id: 'd10', color: '#2962ff', dash: 'dotted' as const };
    const doc = addDrawing(base, vix, styled);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    const reset = updateDrawing(doc, { ...styled, color: undefined, dash: undefined });
    expect(allDrawings(reset)[0].drawing).toEqual({ ...trend, id: 'd10' });

    const count = (d: unknown) => {
      const raw = JSON.parse(JSON.stringify(doc));
      raw.panes[0].layers[0].drawings = [d];
      const parsed = parseChartDoc(raw);
      return parsed && allDrawings(parsed).length;
    };
    expect(count({ ...styled, color: 'red' })).toBe(0);
    expect(count({ ...styled, dash: 'wavy' })).toBe(0);
    expect(count({ ...styled, dash: 'toString' })).toBe(0);
  });

  test('平行通道:三个点往返保留,缺 c 的丢掉', () => {
    const channel = { ...trend, id: 'd4', kind: 'channel' as const, c: { time: '2026-02-10', value: 25 } };
    const doc = addDrawing(base, vix, channel);
    expect(parseChartDoc(JSON.parse(JSON.stringify(doc)))).toEqual(doc);

    const raw = JSON.parse(JSON.stringify(doc));
    raw.panes[0].layers[0].drawings = [{ ...trend, id: 'd9', kind: 'channel' }];
    expect(parseChartDoc(raw)).toEqual(base);
  });

  test('认不出的画线种类(别的版本存的)只丢那一条,同图层的其它画线和整张图照常载入', () => {
    const doc = addDrawing(base, vix, trend);
    const raw = JSON.parse(JSON.stringify(doc));
    raw.panes[0].layers[0].drawings.push({ id: 'd9', kind: 'signpost', a: trend.a, text: '未来的画线' });
    expect(parseChartDoc(raw)).toEqual(doc);
  });
});

describe('画线与标记图层', () => {
  const base = addLayer(EMPTY_DOC, 'vix', '#ff0000');
  const id = base.panes[0].layers[0].id;
  const doc = addDrawing(base, id, { id: 'd1', kind: 'hline', value: 20 });

  test('改成竖线 / 色带时画线跟着丢,存档仍能载回', () => {
    const marked = setLayerRender(doc, id, { kind: 'events' });
    expect(findLayer(marked, id)?.layer).not.toHaveProperty('drawings');
    expect(parseChartDoc(JSON.parse(JSON.stringify(marked)))).not.toBeNull();
  });

  test('导入时标记图层带画线拒收', () => {
    const raw = JSON.parse(JSON.stringify(doc));
    raw.panes[0].layers[0].render = { kind: 'background' };
    expect(parseChartDoc(raw)).toBeNull();
  });
});

test('画线:日期超出 0000–9999 年(外推太远)的不写进文档', () => {
  const base = addLayer(EMPTY_DOC, 'vix', '#ff0000');
  const id = base.panes[0].layers[0].id;
  expect(addDrawing(base, id, { id: 'd1', kind: 'vline', time: '-000282-08-01' })).toBe(base);
  const doc = addDrawing(base, id, { id: 'd1', kind: 'vline', time: '2026-01-05' });
  expect(updateDrawing(doc, { id: 'd1', kind: 'vline', time: '+01702-01-01' })).toBe(doc);
});

test('同一条线同一个指标只加一层(振荡类在别的格也算);别的线、平移过的线各自能加', () => {
  const base = twoOnMain();
  const rsi = addIndicator(base, 'l1', 'rsi');
  expect(hasIndicator(rsi, rsi.panes[0].layers[0], 'rsi')).toBe(true);
  expect(addIndicator(rsi, 'l1', 'rsi')).toBe(rsi);
  expect(hasIndicator(rsi, rsi.panes[0].layers[1], 'rsi')).toBe(false);
  expect(hasIndicator(rsi, { ...rsi.panes[0].layers[0], shift: 5 }, 'rsi')).toBe(false);
  expect(addIndicator(rsi, 'l1', 'ema')).not.toBe(rsi);
});

test('再点一下去掉:删掉这条线的这个指标(振荡类那一格空了一并收掉),别的指标不动', () => {
  const both = addIndicator(addIndicator(twoOnMain(), 'l1', 'rsi'), 'l1', 'ema');
  const off = removeIndicator(both, 'l1', 'rsi');
  expect(off.panes).toHaveLength(1);
  expect(hasIndicator(off, off.panes[0].layers[0], 'rsi')).toBe(false);
  expect(hasIndicator(off, off.panes[0].layers[0], 'ema')).toBe(true);
  expect(removeIndicator(off, 'l1', 'macd')).toBe(off);
});

test('独立轴显示刻度:只认独立轴;导入时左右轴写 show 拒收', () => {
  const doc = {
    v: 1 as const,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        scales: [
          { id: 'right', side: 'right' as const },
          { id: 's1', side: 'overlay' as const },
        ],
        layers: [
          { id: 'l1', series: 'SPY', scale: 'right', color: '#111111' },
          { id: 'l2', series: 'TLT', scale: 's1', color: '#222222' },
        ],
      },
    ],
  };
  const on = setScaleShow(doc, 'p1', 's1', true);
  expect(on.panes[0].scales[1]).toEqual({ id: 's1', side: 'overlay', show: true });
  expect(setScaleShow(doc, 'p1', 'right', true)).toBe(doc);
  expect(setScaleShow(on, 'p1', 's1', false).panes[0].scales[1]).toEqual({ id: 's1', side: 'overlay' });
  expect(parseChartDoc(JSON.parse(JSON.stringify(on)))).toEqual(on);
  const bad = JSON.parse(JSON.stringify(doc));
  bad.panes[0].scales[0].show = true;
  expect(parseChartDoc(bad)).toBeNull();
});

describe('可视区 range', () => {
  const base = addLayer(EMPTY_DOC, 'yh:SPY', '#2f6fd6');
  const r = { from: '1998-10-01', to: '2000-03-31' };

  test('parseChartDoc:合法的留下;不存在的日期 / from ≥ to 只丢 range,图照收', () => {
    expect(parseChartDoc({ ...base, range: r })?.range).toEqual(r);
    expect(parseChartDoc({ ...base, range: { from: '2023-02-30', to: '2023-06-01' } })).toEqual(base);
    expect(parseChartDoc({ ...base, range: { from: '2000-01-03', to: '2000-01-03' } })).toEqual(base);
  });

  test('不写止日 = 到最新,照收;止日写坏了整个 range 丢掉', () => {
    expect(parseChartDoc({ ...base, range: { from: '2015-01-02' } })?.range).toEqual({ from: '2015-01-02' });
    expect(parseChartDoc({ ...base, range: { from: '2015-01-02', to: 'x' } })).toEqual(base);
  });

  test('normalize 与编辑操作不丢 range', () => {
    const doc = { ...base, range: r };
    expect(normalize(doc).range).toEqual(r);
    expect(addLayer(doc, 'yh:QQQ', '#ef4444').range).toEqual(r);
  });
});
