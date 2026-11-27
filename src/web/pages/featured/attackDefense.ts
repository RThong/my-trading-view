// 「特色指标 · 攻防」tab:上 QQQ 蜡烛 + XLP 收盘线,下 XLP / QQQ 比值 + 慢线背景(ZigZag 攻防 regime)+ 快线底部细带。
// 序列都由服务端算好(shared/calc/attackDefense),这里只是一份 ChartDoc,与图表编辑器同一格式。
import { FAST_BAND, FAST_MA, SWING_PCT } from '../../../shared/calc/attackDefense';
import { ROTATION_LABELS } from '../../../shared/calc/rotationPhase';
import { SIGNED_DOWN, SIGNED_UP } from '../../chart/palette';
import type { ChartDoc, Layer } from '../../views/chartDoc/chartDoc';

// 防守绿、进攻红:同全站涨绿跌红
const DEFENSE = SIGNED_UP;
const OFFENSE = SIGNED_DOWN;
// 慢线背景:已确认的深一些,末段待定(拐点还没确认,随时可能被改写)浅一些;快线细带用近实色,和背景分得开
const CONFIRMED = 0.35;
const PENDING = 0.15;
const STRIP = 0.9;

function band(id: string, series: string, title: string, color: string, opacity: number, strip?: true): Layer {
  return { id, series, scale: 'right', color, title, render: { kind: 'background', opacity, ...(strip && { strip }) } };
}

// 上格的轮动阶段标注(高切低 → 通杀 → 见底,见 shared/calc/rotationPhase)。两层阶段分开放、不叠色:
// 整格背景 = 最终阶段(事后倒推到极值日);底部细带 = 当时每天收盘时的状态(回测「那天屏幕上是什么」)。箭头只留当时的
function tri(
  id: string,
  series: string,
  title: string,
  color: string,
  shape: 'up' | 'down',
  text?: Record<string, string>,
): Layer {
  return { id, series, scale: 'right', color, title, render: { kind: 'markers', shape, ...(text && { text }) } };
}
const ROTATION: Layer[] = [
  tri('rp8', 'rpLabel', '分型', '#737373', 'down', ROTATION_LABELS),
  // 当时能出手的那天:每一波恐慌里 A 第一次出现在屏幕上的日子(磨底型要等下一周周线背离确认)
  tri('rp16', 'rpAction', '买点确认', '#0284c7', 'up', { '1': '确认' }),
  // 只在实时恐慌期间出现:这一波 VIX ≥ 30 还没结束,QQQ 再创新低它就挪过去
  tri('rp11', 'rpLowACandidate', 'A 候选', '#86efac', 'up', { '1': 'A 候选' }),
  // 细带排在背景前面(同格里排前面的画在上层),否则半透明背景盖上去混色
  band('rp17', 'rpNowRotate', '当时:高切低', '#f59e0b', STRIP, true),
  band('rp18', 'rpNowKill', '当时:通杀', '#ef4444', STRIP, true),
  band('rp19', 'rpNowBottom', '当时:见底', '#16a34a', STRIP, true),
  band('rp9', 'rpRotate', '最终:高切低', '#f59e0b', 0.15),
  band('rp10', 'rpKill', '最终:通杀', '#ef4444', 0.15),
];

export const ATTACK_DEFENSE: ChartDoc = {
  v: 1,
  panes: [
    {
      id: 'p1',
      stretch: 1,
      scales: [
        { id: 'right', side: 'right' },
        { id: 'left', side: 'left' },
      ],
      layers: [
        { id: 'l1', series: 'qqq', scale: 'right', color: '#38bdf8', title: 'QQQ', render: { kind: 'candle' } },
        { id: 'l4', series: 'XLP', scale: 'left', color: '#a78bfa', title: 'XLP' },
        ...ROTATION,
      ],
      desc: [
        '定义:QQQ(纳指 100 ETF,进攻)蜡烛,右轴;XLP(必需消费 ETF,防守)收盘价,紫线,左轴。',
        '读法:高切低 = QQQ 往下、XLP 往上(资金从进攻挪到防守,下格比值上行);',
        '通杀 = 两条一起往下(防守也被卖,下格比值可能不动,要看这一格)。',
        '',
        '阶段标注(算法自动,1999 起),两层颜色分开看:',
        '· 整格背景 = 最终阶段(事后定下,倒推到极值日):黄 = 高切低(QQQ 高点 → XLP 高点),红 = 通杀(XLP 高点 → 底)。',
        '· 底部细带 = 当时每天收盘时的状态(只用到当天为止的数据):黄 = 高切低、红 = 通杀、绿 = 见底。回测看这条:',
        '  细带和背景不一致的地方,就是当时判错、后来改掉的(如 2022 年 3 月细带已经红了,背景还是黄 —— 4 月 XLP 新高又退回黄;7~9 月细带绿了一段又变回红)。',
        '↑ 蓝「确认」= 当时能出手的那天:每一波恐慌里第一次出现阶段低点的日子(磨底型要等周线背离确认,比低点晚一两周)。',
        '↑ 淡绿「A 候选」只在实时恐慌期间出现:这一波 VIX ≥ 30 还没结束,低点还会往下挪。',
        '顶上 ↓ 旁的字是分型:第一阶段 VIX 曾 ≥ 30 = 磨底型(第一次见底常是反弹,要等周线背离、分批),否则 V 形(确认基本就是底)。',
        '规则:高切低 = QQQ 距 250 日高点 ≤ −5%、XLP 距 60 日高点 ≥ −2%、XLP 60 日涨 ≥ 2%、XLP/QQQ 60 日涨 ≥ 10%;',
        'XLP 高点只在 QQQ 第一次 EMA20 下穿 EMA50 之后找;通杀 = XLP 从高点回撤 ≥ 5% 且 VIX ≥ 25;见底 = 低点后 QQQ 反弹 ≥ 10% 且 VIX < 25。',
        '阶段低点 = 一波 VIX ≥ 30 的恐慌里 QQQ 最低那天;磨底型还要这一波里出现过周线底背离(周线 RSI6 跌破 30 后拐头,和上一个超卖拐点比价更低、RSI6 高 ≥ 2 或 MACD 更高,下一周拐头确认)。',
        '背景不画的轮:确认时 HY 利差 ≥ 6%(信用危机型,如 2008)、第一阶段不足 20 个交易日、没走到通杀的(细带照画当时的样子)。',
        '⚠️ 只作参考:完整样本只有 4 轮(磨底型只有 2000–02、2022),阈值按历史定,可能过拟合。底色只在日线画。',
      ].join('\n'),
    },
    {
      id: 'p2',
      stretch: 1,
      scales: [{ id: 'right', side: 'right' }],
      // 同格里排在前面的画在上层(同 TradingView):快线细带要压在慢线背景上面,否则半透明的背景盖上去混成橄榄色
      layers: [
        // 中性灰:压在红绿背景上、明暗两种底色下都看得清
        { id: 'l3', series: 'xlpQqq', scale: 'right', color: '#78716c', title: 'XLP/QQQ' },
        { id: 'l2', series: 'xlpQqqMa20', scale: 'right', color: '#f59e0b', title: `MA${FAST_MA}` },
        band('st1', 'adFastDefense', '快线防守', DEFENSE, STRIP, true),
        band('st2', 'adFastOffense', '快线进攻', OFFENSE, STRIP, true),
        band('bg1', 'adZigDefense', '防守', DEFENSE, CONFIRMED),
        band('bg2', 'adZigOffense', '进攻', OFFENSE, CONFIRMED),
        band('bg3', 'adZigDefensePending', '防守(待定)', DEFENSE, PENDING),
        band('bg4', 'adZigOffensePending', '进攻(待定)', OFFENSE, PENDING),
      ],
      desc: [
        '定义:XLP / QQQ 比值(收盘价,不计分红),1999 起。',
        'XLP = 必需消费(防守),QQQ = 成长(进攻)。上行(绿)= 防守跑赢 = 避险;下行(红)= 进攻跑赢 = risk-on。',
        `背景(慢,事后确认):ZigZag ${SWING_PCT * 100}% 反转阈值识别的上行 / 下行 regime;拐点回贴到极值日,是事后才知道的;末段未确认用淡色。`,
        `底部细色带(快,当日可知):比值高于 ${FAST_MA} 日均线 ${FAST_BAND * 100}% 以上翻绿、低于 ${FAST_BAND * 100}% 以上翻红,带内保持。`,
        '色带与背景同色 = 一致;色带先翻反色 = 预警(实测约 3 成是假警报:翻绿时 QQQ 不在 ≥10% 回撤里)。',
        '盲区:全市场齐跌时比值不动,齐跌看上格两条线。',
        '⚠️ 背景与细带只在日线画;周 / 月线只剩比值和均线。',
      ].join('\n'),
    },
  ],
};
