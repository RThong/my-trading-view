// EMA 一组(周期与配色照用户常用行情 App moomoo;口径同 Pine ta.ema,见 ./ta)
import { ema } from './ta';
import { closes, list, type CloseDef } from './types';

// 5 橙、20 蓝、50 红、144 粉、169 紫、200 黄、365 绿
const EMA_COLORS: Record<number, string> = {
  5: '#d89050',
  20: '#3a72ce',
  50: '#bd445b',
  144: '#d77084',
  169: '#6a37a7',
  200: '#e9c444',
  365: '#2cc290',
};
/** 年线:7×24 资产默认那组自动带上(见 index 的 inputsOf) */
export const YEAR_EMA = 365;
// 没在上表里的周期(用户自己改的)按顺序取这几色
const EXTRA_COLORS = ['#22d3ee', '#a3e635', '#f472b6', '#fb923c', '#94a3b8'];

function emaColor(n: number, i: number) {
  return EMA_COLORS[n] ?? EXTRA_COLORS[i % EXTRA_COLORS.length];
}

export const EMA: CloseDef = {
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
};
