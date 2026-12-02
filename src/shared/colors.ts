// 全站涨跌色(涨绿跌红)与成交量柱的透明度:指标定义(shared/indicators)和前端图表都用,放 shared。
// 前端从 web/chart/palette 取(那边原样转出),别处不要再写一份色值

/** 符号柱:正绿负红(固定面板与图表编辑器共用) */
export const SIGNED_UP = '#22c55e';
export const SIGNED_DOWN = '#ef4444';

/** #rrggbb → 带透明度的 rgba(背景色带用图层颜色的淡色版) */
export function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

// 成交量柱半透明:单日放量的长柱满色太抢眼(上色的点和不上色时的图层颜色同一个透明度)
export const VOLUME_ALPHA = 0.6;
/** 成交量柱按 K 线涨跌上色(同 TradingView:收 ≥ 开为涨) */
export function volumeColor(up: boolean): string {
  return withAlpha(up ? SIGNED_UP : SIGNED_DOWN, VOLUME_ALPHA);
}
