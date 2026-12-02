// 成交量柱(同 TradingView 的 Volume):输入是 K 线(要成交量和涨跌),只对带成交量的 K 线序列能加(见 chartDoc 的 canAddIndicator)
import { volumeColor } from '../colors';
import type { BarsDef } from './types';

export const VOLUME: BarsDef = {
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
};
