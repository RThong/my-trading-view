// RSI 一组(口径同 Pine ta.rsi,见 ./ta);配色照 moomoo:6 橙 / 12 蓝 / 24 紫
import { rsi } from './ta';
import { closes, list, type CloseDef } from './types';

const RSI_COLORS = ['#d89050', '#3a72ce', '#c04fd6'];
// 超卖 / 中轴 / 超买分界(同 TradingView / moomoo 的 RSI 默认水平线)
const RSI_LEVELS = [30, 50, 70];

export const RSI: CloseDef = {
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
};
