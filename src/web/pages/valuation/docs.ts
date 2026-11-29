// 「估值」视角各 regime tab 的 ChartDoc(合进 pages/regimeDims 的 REGIME_DOCS)。
import type { RegimeDocs } from '../../views/regime/regimeChart.hooks';
import { RESONANCE } from '../../views/regime/descSnippets';
import { ruleMarks } from '../../views/chartDoc/ruleMarks';

export const VALUATION_DOCS = {
  // 估值:席勒 CAPE(PE10)。高=贵=未来回报低=风险(红);低=便宜=机会(绿)。
  valuation: {
    v: 1,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l1',
            series: 'cape',
            scale: 'right',
            color: '#eab308',
            title: '席勒 CAPE (PE10 周期调整市盈率)',
            // 图看 1990+(含互联网泡沫),但 CAPE 结构性抬升,分位只用 2000+ 才有说服力。
            ...ruleMarks('cape'),
          },
          { id: 'l3', series: 'capeDaily', scale: 'right', color: '#a3a3a3', title: '日频(自算)' },
        ],
        desc: [
          '定义:席勒 CAPE(周期调整市盈率 PE10)。股市长期估值,对象是整体大盘、不适合套个股。',
          '黄线 = Shiller 官方月度值(shillerdata.com 的 ie_data.xls,拉不到退 multpl);灰线 = 日频自算(2006-12 起):',
          '当日标普 500 收盘 × 当月 CAPE ÷ 当月均价,即当日实际价格 ÷ 十年平均实际盈利(E10)。月内日点的均值与官方月度值逐月相等。',
          '⚠️ E10 本身滞后:盈利要等财报,Shiller 文件最近 1~3 个月的盈利是他的插值 / 预估,文件更新后最近几个月会被改写;',
          '文件之后的日子沿用最后一个月的 E10 与 CPI,灰线只反映价格变动。当月那个黄点是 Shiller 更新文件那天的快照,不是月均。',
          '高 = 贵 = 未来 10 年回报低(风险端,红);低 = 便宜。约 40X = 系统性预警值。',
          '与 10Y 联动:预警区估值 + 杠杆集中的市场,承受不起 10Y 冲上 5%。',
          '',
          '⚠️ 40X 不是恒定阈值 —— 中枢随无风险利率与会计口径结构性抬升,利率环境变了要重定。',
          '(分位只用 2000+ 算,长历史比不公平。)',
          '⚠️ 单看高估值只值得关注。' + RESONANCE,
        ].join('\n'),
      },
      {
        id: 'p2',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l2',
            series: 'ecyDaily',
            scale: 'right',
            color: '#38bdf8',
            title: '超额 CAPE 收益率 ECY = 100/CAPE − 实际 10Y(%,日频)',
            render: { kind: 'line', baseline: 0 },
          },
        ],
        desc: [
          '定义:CAPE 盈利收益率(100 / 日频 CAPE)减当日 10Y TIPS 实际收益率(财政部)。日频,2018 起(实际利率腿从全站起点拉)。',
          '月度版(100 / 月度 CAPE − 同月实际利率日均)接口里另有 ecy,图表编辑器可搜。',
          '读法:股票相对实际债券多给的那部分收益。低 / 为负 = 股票相对债券没有补偿,估值靠增长预期撑着。',
          '',
          '⚠️ 只是「股权风险溢价 − 实际增长 g」的**代理**,不是 ERP 本身:CAPE 的盈利是 10 年实际均值,不含增长预期;',
          '盈利高增长期(如 AI 资本开支周期)它会系统性偏低。读走势和与历史的相对位置,别当绝对阈值。',
        ].join('\n'),
      },
    ],
  },
} satisfies RegimeDocs;
