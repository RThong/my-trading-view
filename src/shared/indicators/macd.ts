// MACD(口径见 ./ta:柱按国内软件 ×2);配色照 moomoo:DIF 橙 / DEA 蓝
import { macd } from './ta';
import { closes, num, type CloseDef } from './types';

export const MACD: CloseDef = {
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
};
