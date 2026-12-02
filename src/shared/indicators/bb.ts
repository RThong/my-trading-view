// 布林带(口径同 Pine ta.bb,见 ./ta)。只画上下轨:中轨 = SMA,与同周期 EMA 几乎重合(20 日差 ~0.3%),
// 和 EMA 同开时是重复的一条线。两层:内层(标准布林带,填底色)+ 外层;顺序从上到下,图例同序。
// key 固定为 upper3 / upper / lower / lower3:改倍数不换 key,渲染层不重建、存档里的单独显隐照用
import { bollinger, needsLogScale } from './ta';
import { num, type Bar, type CloseDef } from './types';

const BB_COLOR = '#a1a1aa'; // 内层(标准带)
const BB3_COLOR = '#71717a'; // 外层(同 moomoo BOLL(20,2,1,3) 的 UPPER3/LOWER3),压暗一档、不填色
const BB_FILL = 'rgba(96, 165, 250, 0.1)'; // 通道底色:淡蓝,压在蜡烛下层

export const BB: CloseDef = {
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
};
