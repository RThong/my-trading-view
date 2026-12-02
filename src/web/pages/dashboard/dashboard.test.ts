import { describe, expect, test } from 'bun:test';
import type { ChartDoc } from '../../views/chartDoc/chartDoc';
import { droppedCount, EMPTY_DASHBOARD, parseDashboard, type Dashboard } from './dashboard';

const DOC: ChartDoc = {
  v: 1,
  panes: [
    {
      id: 'p1',
      stretch: 1,
      scales: [{ id: 'right', side: 'right' }],
      layers: [{ id: 'l1', series: 'SPY', scale: 'right', color: '#3987e5' }],
    },
  ],
};
const STORE: Dashboard = {
  v: 1,
  perspectives: [
    { id: 'p1', label: '我的', tabs: [{ id: 't1', label: '黄金', blocks: [{ id: 'b1', kind: 'chart', doc: DOC }] }] },
  ],
};

describe('parseDashboard', () => {
  test('完好的存档原样读回', () => {
    expect(parseDashboard(JSON.parse(JSON.stringify(STORE)))).toEqual(STORE);
  });

  test('不是存档 / 版本不对 → 空', () => {
    expect(parseDashboard(null)).toEqual(EMPTY_DASHBOARD);
    expect(parseDashboard({ v: 2, perspectives: [] })).toEqual(EMPTY_DASHBOARD);
  });

  test('坏的那一项单独丢掉,其余照留', () => {
    const raw = {
      v: 1,
      perspectives: [
        {
          id: 'p1',
          label: '我的',
          tabs: [
            {
              id: 't1',
              label: '黄金',
              blocks: [
                { id: 'b0', kind: 'chart', doc: { v: 9 } },
                // 空图(一格都没有)
                { id: 'b2', kind: 'chart', doc: { v: 1, panes: [] } },
                STORE.perspectives[0].tabs[0].blocks[0],
              ],
            },
            { id: 't2', blocks: [] },
          ],
        },
        { label: '没有 id' },
      ],
    };

    expect(parseDashboard(raw)).toEqual(STORE);
    // 丢了:两张坏图 + 没 label 的 tab + 没 id 的视角(页面据此报红条)
    expect(droppedCount(raw, parseDashboard(raw))).toBe(4);
    expect(droppedCount(STORE, parseDashboard(STORE))).toBe(0);
  });

  test('同一层 id 重复只留第一个,丢掉的计数', () => {
    const tab = STORE.perspectives[0].tabs[0];
    const raw = { v: 1, perspectives: [{ ...STORE.perspectives[0], tabs: [tab, { ...tab, label: '重复' }] }] };

    expect(parseDashboard(raw).perspectives[0].tabs.map((t) => t.label)).toEqual([tab.label]);
    expect(droppedCount(raw, parseDashboard(raw))).toBe(2);
  });
});
