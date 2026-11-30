// 「宏观」视角各 regime tab 的 ChartDoc(合进 pages/regimeDims 的 REGIME_DOCS)。
import type { RegimeDocs } from '../../views/regime/regimeChart.hooks';
import { FICC_TRIANGLE } from '../../views/regime/descSnippets';

export const MACRO_DOCS = {
  macro: {
    v: 1,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l1',
            series: 'usd',
            scale: 'right',
            color: '#38bdf8',
            title: '美元指数 DXY',
            render: { kind: 'candle' }, // DXY 画蜡烛(用 data.ohlc.usd)
          },
        ],
        desc: [
          '定义:美元指数 DXY(对一篮子货币),蜡烛图。',
          '走强 = 压新兴市场 / 商品 / 风险资产;走弱 = 宽松。',
          '',
          '⭐ 关键不是水平,是**波动率**:低波横盘 = carry 不受扰动、资金安心留在美股核心;',
          '波动率一起来 = 全球流动性再分配,反身性加速。',
          FICC_TRIANGLE,
        ].join('\n'),
      },
    ],
  },
  // ISM 景气:头条(制造 vs 服务)+ 价格分项(制造 vs 服务)。两格各自同轴叠画 —— 同单位(扩散指数),
  // 而且「谁在上面」本身就是信息(服务业景气 / 通胀是否脱离制造业单独走)。
  // **分界线是 50 不是分位**:扩散指数的 50 是定义上的「与上月持平」,锚不会漂;分位带在这里反而是自指。
  ism: {
    v: 1,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l1',
            series: 'ismMfg',
            scale: 'right',
            color: '#38bdf8',
            title: 'ISM 制造业 PMI',
            render: { kind: 'line', baseline: 50 },
          },
          { id: 'l2', series: 'ismSvc', scale: 'right', color: '#f97316', title: 'ISM 服务业 PMI' },
        ],
        desc: [
          '定义:ISM 采购经理人调查的扩散指数(制造业 / 服务业),月频。**50 = 与上月持平**,',
          '上方 = 扩张、下方 = 收缩。每月第 1 个工作日发制造业、第 3 个工作日发服务业(10:00 ET)。',
          '',
          '读法:看**方向与离 50 的距离**,不看绝对水平的小数点。两条背离时(如制造业 < 50、服务业 > 55),',
          '经济的重心在服务业 —— 利率对它的敏感度与对制造业不同,别用制造业单条判整体。',
          '',
          '⚠️ **交货时间是反向计入头条的**:供应商交货变慢 → PMI 被**抬高**。供应冲击期(战争 / 港口 / 能源)',
          '头条里有一块是瓶颈不是需求,方向对利率仍偏鹰(瓶颈即通胀),但性质是滞胀不是过热。',
          '⚠️ 回填自 PR Newswire 历年发布件:每个月留的是**最后一次被发布的读数**(次月那篇会带回上月值),',
          'ISM 每年 1 月重估季节因子只能带回上一个月,更早月份仍是当时的初值 —— 读水平与方向够用,精确回测不够。',
          '⚠️ 与 S&P Global PMI 是两套调查(样本、权重、服务业头条定义都不同),同月数字不同甚至方向相反都正常。',
        ].join('\n'),
      },
      {
        id: 'p2',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l3',
            series: 'ismMfgPrices',
            scale: 'right',
            color: '#38bdf8',
            title: 'ISM 制造业 Prices',
            render: { kind: 'line', baseline: 50 },
          },
          { id: 'l4', series: 'ismSvcPrices', scale: 'right', color: '#f97316', title: 'ISM 服务业 Prices' },
        ],
        desc: [
          '定义:ISM 调查的**价格分项**(采购端付出的价格,不是企业售价),扩散指数,50 = 价格与上月持平。',
          '**这是 PMI 里对利率最敏感的一格** —— 它是 CPI / PCE 的上游,领先商品通胀约 1~3 个月。',
          '',
          '读法:高于 50 越远 = 涨价面越广。制造业那条对油价、原材料极敏感(波动大);',
          '服务业那条含人工成本,更粘 —— **服务业 Prices 居高不下比制造业冲高更难对付**。',
          '',
          '⚠️ 扩散指数只数「涨的企业比跌的多多少」,**不含涨幅**:70 可能是很多家小涨,也可能是少数家暴涨。',
          '⚠️ 回填口径同上一格(每月最后一次被发布的读数,非官方修订后全序列)。',
        ].join('\n'),
      },
      {
        id: 'p3',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l5',
            series: 'ismMfgNewOrders',
            scale: 'right',
            color: '#22c55e',
            title: 'ISM 制造业 新订单',
            render: { kind: 'line', baseline: 50 },
          },
          { id: 'l6', series: 'ismMfgInventories', scale: 'right', color: '#eab308', title: 'ISM 制造业 库存' },
          { id: 'l7', series: 'ismMfgEmployment', scale: 'right', color: '#a3a3a3', title: 'ISM 制造业 就业' },
        ],
        desc: [
          '定义:ISM 制造业月报里的三个分项(扩散指数,50 = 与上月持平):新订单(需求)、库存(企业自己的原材料库存)、就业。',
          '',
          '读法:新订单是头条里最领先的分项;新订单在库存上方 = 需求跑在补库前面(生产要跟上),反过来 = 补库多于需求。',
          '就业滞后,用来确认而不是预判。',
          '',
          '⚠️ 别给「新订单 − 库存」配固定领先月数或拟合股价:样本内好看,换周期就失效。',
          '⚠️ 服务业的库存是服务企业自己的库存变动,同名不同义,别和制造业比水平。回填口径同上一格。',
        ].join('\n'),
      },
      {
        id: 'p4',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l8',
            series: 'ismSvcNewOrders',
            scale: 'right',
            color: '#22c55e',
            title: 'ISM 服务业 新订单',
            render: { kind: 'line', baseline: 50 },
          },
          { id: 'l9', series: 'ismSvcInventories', scale: 'right', color: '#eab308', title: 'ISM 服务业 库存' },
          { id: 'l10', series: 'ismSvcEmployment', scale: 'right', color: '#a3a3a3', title: 'ISM 服务业 就业' },
        ],
        desc: [
          '定义:ISM 服务业月报的同名三个分项(扩散指数,50 = 与上月持平)。',
          '',
          '读法同上一格:新订单领先、就业滞后。服务业占美国经济大头,新订单这条比制造业那条更贴总需求。',
          '',
          '⚠️ 服务业的库存是服务企业自己的库存变动(多数服务业库存很薄),波动大、信息量低,别和制造业库存比水平。',
          '⚠️ 回填口径同上(每月最后一次被发布的读数,非官方修订后全序列)。',
        ].join('\n'),
      },
      {
        id: 'p5',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l11',
            series: 'phillyFutureActivity',
            scale: 'right',
            color: '#a78bfa',
            title: '费城联储制造业 未来一般活动',
            render: { kind: 'line', baseline: 0 },
          },
        ],
        desc: [
          '定义:费城联储制造业调查里「你预计 6 个月后本厂总体经营活动会怎样」的扩散指数 = 答「增加」的比例 − 答「减少」的比例,季调,月频。',
          '**0 = 持平**(不是 ISM 那种 50);可正可负。每月第三个周四发,当月就出,比 ISM 早约两周。FRED GAFDFSA066MSFRBPHI。',
          '',
          '读法:看的是企业的预期,不是已经发生的活动。和上面几格 ISM 的现状读数对照:预期掉头而现状没动,是情绪先走一步。',
          '',
          '⚠️ 预期不等于领先 6 个月:问的是「对未来 6 个月的看法」,实际兑现与否、提前多久都不固定,别把线平移 6 个月去对 ISM 或股价。',
          '⚠️ 只覆盖费城联储辖区(宾夕法尼亚州东部和中部、新泽西州南部、特拉华州)的制造业,样本小、单月跳动大(2026-09 → 10 从 52.9 掉到 33)。',
        ].join('\n'),
      },
    ],
  },
  // 就业:芝加哥联储 CFLMI。失业率是「存量」,这里拆成「流入」(离职)和「流出」(找到工作)两个流量,
  // 再看按当前流量失业率会收敛到哪(流量一致失业率)。三格月频,都画阶梯线。
  labor: {
    v: 1,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        // 疫情时两条冲到 15~18%(粉线到 2021-03 才回 6% 以下),不夹的话近几年 4% 附近两条线的间距看不见
        scales: [{ id: 'right', side: 'right', clampVisibleTo: [3, 6] }],
        layers: [
          {
            id: 'l1',
            series: 'lmiFlowUnemp',
            scale: 'right',
            color: '#f472b6',
            title: '流量一致失业率 (%,CFLMI)',
            render: { kind: 'line', step: true },
          },
          {
            id: 'l2',
            series: 'unrate',
            scale: 'right',
            color: '#a3a3a3',
            title: '官方失业率 (%,BLS)',
            render: { kind: 'line', step: true },
          },
        ],
        desc: [
          '定义:流量一致失业率 = 离职率 ÷ (离职率 + 失业者流出率),即「照现在的流入流出速度,失业率最终会停在哪」。芝加哥联储 CFLMI,月频。',
          '灰线是 BLS 公布的实际失业率(U-3,FRED)。',
          '',
          '⭐ 读法:粉线在灰线上方 = 失业率还会往上走(流入多于流出);在下方 = 会往下走。',
          '  · 2022 年均 3.36%(劳动力市场最紧)→ 2024 年均 4.04% → 2026 上半年 4.38%;2026 年大部分月份高于官方(如 6 月 4.49 对 4.2)',
          '',
          '⚠️ **纵轴夹在 3% ~ 6%,超出部分在图上看不见**(线被裁在格子边缘):疫情时官方失业率冲到 14.8%、流量一致失业率冲到 18.2%(2020-04),粉线到 2021-03 才回到 6% 以下,这段都看不见;不夹的话近几年两条线贴在一起分不开。十字光标移过去,图例读出来的仍是真值。',
          '⚠️ CFLMI 是模型估计(把 CPS 流量与失业金申领、招聘广告等高频数据合成),每月两次发布,BLS 就业报告前先出 advance、之后出 final,读数会小幅修订。',
        ].join('\n'),
      },
      {
        id: 'p2',
        stretch: 1,
        scales: [{ id: 'right', side: 'right', clampVisibleTo: [35, 60] }],
        layers: [
          {
            id: 'l3',
            series: 'lmiHiring',
            scale: 'right',
            color: '#22c55e',
            title: '失业者流出率 (%,CFLMI)',
            render: { kind: 'line', step: true },
          },
        ],
        desc: [
          '定义:失业者中当月找到工作或退出劳动力的比例,%(官方名 Hiring Rate for Unemployed Workers)。「失业了多久能出去」的速度。',
          '',
          '⭐ 这格是本轮的主角:2022 年均 55.9% → 2024 年 48.2% → 2026 上半年 44.8%,一路往下 = 企业「少招人」。',
          '  · 2020-05 最低 17.8%(疫情停摆)',
          '',
          '⚠️ **纵轴夹在 35% ~ 60%,超出部分在图上看不见**:2020-05 跌到 17.8%,不夹会把近几年的下滑压平。十字光标移过去仍是真值。',
          '⚠️ 含「退出劳动力」(不只是找到工作),所以它下降不全是招聘冷,也可能是更多人留在失业状态里继续找。',
        ].join('\n'),
      },
      {
        id: 'p3',
        stretch: 1,
        scales: [{ id: 'right', side: 'right', clampVisibleTo: [1.6, 2.8] }],
        layers: [
          {
            id: 'l4',
            series: 'lmiSeparations',
            scale: 'right',
            color: '#f97316',
            title: '离职率 (%,CFLMI)',
            render: { kind: 'line', step: true },
          },
        ],
        desc: [
          '定义:在职者当月因被裁、辞职或被解雇而进入「无工作」状态的比例,%(官方名 Layoffs and Other Separations Rate)。',
          '',
          '⭐ 读法:这条冲高 = 「多裁人」型的走弱(衰退的典型样子);平稳 = 没有裁员潮。',
          '  · 2020-04 最高 4.07%(疫情);2019 年均 1.99%、2022 年 1.94%、2026 上半年 2.06% —— 一直稳在 2% 左右',
          '⚠️ **纵轴夹在 1.6% ~ 2.8%,超出部分在图上看不见**:2020-04 冲到 4.07%,不夹的话 2% 附近的小起伏看不出来。十字光标移过去仍是真值。',
          '和上一格合起来就是「少招人、不裁人」(low-hire, low-fire):失业率慢慢上爬,但不是裁员推的。哪天这条也开始抬头,性质就变了。',
        ].join('\n'),
      },
      {
        id: 'p4',
        stretch: 1,
        // 只裁 2020 疫情(首次申领 600 万、持续申领 2300 万):上限取 2001 / 2008 两轮衰退峰值之上,那两段完整可见
        scales: [
          { id: 'right', side: 'right', clampVisibleTo: [150, 700] },
          { id: 'left', side: 'left', clampVisibleTo: [1000, 7000] },
        ],
        layers: [
          {
            id: 'l5',
            series: 'initialClaims',
            scale: 'right',
            color: '#f97316',
            title: '首次申领失业金 (千人,右轴)',
          },
          {
            id: 'l6',
            series: 'continuingClaims',
            scale: 'left',
            color: '#a3a3a3',
            title: '持续申领失业金 (千人,左轴)',
          },
        ],
        desc: [
          '定义:每周新提交的失业金申请(首次,FRED ICSA)与仍在领取的人数(持续,CCSA),季调,千人。',
          '劳工部每周四发:首次申领截至上周六,持续申领再晚一周。点标在周截止日(周六)的前一天周五。',
          '',
          '读法:首次申领 = 裁员的最快读数(周频,比月度就业报告早);持续申领 = 失业者找到工作的难度。',
          '首次平稳、持续抬升 = 不怎么裁但很难再就业(和上面「少招人、不裁人」同一件事)。',
          '',
          '⚠️ **两个纵轴都夹了,只裁疫情那段**(右轴 150~700、左轴 1000~7000):首次申领 2020-03 ~ 2021-02、持续申领 2020-03 ~ 2020-10 超出上限(峰值约 600 万 / 2300 万),' +
            '贴在格子顶边的不是真实水平,十字光标读出来仍是真值。2001 / 2008 两轮衰退(首次申领峰值约 66 万、持续申领约 660 万)完整可见。',
          '⚠️ 单周噪声大(节假日、季调、个别州的申领系统),看 4 周趋势;季调在年初与 7 月车厂停工周常失真。',
        ].join('\n'),
      },
    ],
  },
  // GDP:实际 GDP 环比年化,季频柱(正绿负红)。只有官方公布值,不接即时预测(GDPNow)
  gdp: {
    v: 1,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        // 2020Q2 −28.0%、Q3 +34.9%,不夹的话其余季度全挤在 0 附近
        scales: [{ id: 'right', side: 'right', clampVisibleTo: [-6, 8] }],
        layers: [
          {
            id: 'l1',
            series: 'gdpReal',
            scale: 'right',
            color: '#38bdf8',
            title: '实际 GDP 环比年化 (%)',
            render: { kind: 'signed' },
          },
        ],
        desc: [
          '定义:美国实际 GDP(扣掉通胀)比上一季度的增速,按年化折算(季度增速 × 约 4)。BEA 发布,FRED `A191RL1Q225SBEA`,季频。',
          '每根柱画在季末(Q3 画在 9-30);初值要到季末后约一个月才公布(Q3 在 10 月底),所以最右一根的季末离今天约 1~4 个月。',
          '',
          '⭐ 读法:2% 上下是美国的常态增速;连续两个季度为负是常说的「技术性衰退」(2022Q1−Q2 只有 −1.0 / +0.6,最终修订后并未连负)。',
          '  · 近况:2025Q1 0.1% → Q2 4.0% → Q3 3.9% → Q4 0.2% → 2026Q1 2.5% → Q2 2.2% → Q3 3.4%',
          '',
          '⚠️ **纵轴夹在 −6% ~ 8%**:2020Q2 −28.0%、2020Q3 +34.9% 两根柱被裁在格子边缘,十字光标移过去图例读出来的仍是真值。',
          '⚠️ 每季先出初值(advance),之后一个月一次修订(second / third),每年 9 月还有年度修订;FRED 给的是**最新修订值**,不是当时市场看到的初值。',
        ].join('\n'),
      },
      {
        id: 'p2',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l2',
            series: 'coreCapexOrders',
            scale: 'right',
            color: '#22c55e',
            title: '核心资本品新订单 (十亿美元)',
          },
          {
            id: 'l3',
            series: 'coreCapexShipments',
            scale: 'right',
            color: '#a3a3a3',
            title: '核心资本品出货 (十亿美元)',
          },
        ],
        desc: [
          '定义:非国防、剔除飞机的资本品新订单(FRED NEWORDER)与出货(ANXAVS),月频,季调,十亿美元(名义)。Census M3 报告,约次月底发。',
          '',
          '读法:企业设备投资的月度代理 —— 出货直接进 GDP 的设备投资一项,新订单领先出货几个月。',
          '新订单持续高于出货 = 积压在增加(后面几个月的出货有支撑);反过来 = 投资在降温。',
          '',
          '⚠️ 名义值,没扣价格:设备涨价期水平会被抬高,读斜率时心里打个折。',
          '⚠️ 每月先出 advance(耐用品报告,只有订单与出货),一周后完整 M3 修订;次月还会再修。',
        ].join('\n'),
      },
      {
        id: 'p3',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l4',
            series: 'electronicsOrders',
            scale: 'right',
            color: '#a78bfa',
            title: '电脑与电子产品新订单(不含半导体,十亿美元)',
          },
        ],
        desc: [
          '定义:Census M3「电脑与电子产品」新订单(FRED A34SNO),月频,季调,十亿美元(名义)。和上一格核心资本品订单并读。',
          '',
          '读法:按金额统计的电子硬件需求,比 ISM 扩散指数更聚焦电子行业;覆盖电脑、存储、通信设备、导航与测量仪器、非半导体电子元件等。',
          '',
          '⚠️ **不含半导体**:Census 不采集半导体行业的新订单(FRED 说明原文「Data on New Orders for the Semiconductor Industry are not available」)。',
          '所以它不是芯片需求的读数,当 AI 实体订单代理时只覆盖服务器 / 网络 / 仪器那一侧。',
          '⚠️ **没画出货**:同口径的出货(A34SVS,接口里有 electronicsShipments)**含**半导体,订单 < 出货是口径差(差额约等于半导体出货),',
          '不是需求走弱;拆半导体出货的序列 FRED 2010 年就停了,凑不出同口径的那条,所以别拿两条相比看「订单领先出货」。',
          '⚠️ 名义值;先出 advance、一周后完整 M3、次月再修,同上一格。',
        ].join('\n'),
      },
    ],
  },
} satisfies RegimeDocs;
