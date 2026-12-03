// 「AI」视角各 regime tab 的 ChartDoc(合进 pages/regimeDims 的 REGIME_DOCS)。
import type { RegimeDocs } from '../../views/regime/regimeChart.hooks';
import { curveHistoryDoc } from '../curveHistory';

// compute dim 四格共用的口径提醒与署名:用户一次只 hover 一格,逐格手写会改一处漏一处。
const ORNN_NOTE = [
  '⚠️ 只覆盖 neocloud(CoreWeave、Lambda 一类),不含 AWS / Azure / GCP 大云;Ornn 自己也做算力交易。',
  '历史从 2026-09 起(免费层只给 90 天,之后每天攒)。',
  '数据:Ornn Compute Price Index(data.ornn.com),免费层无需 key。',
].join('\n');

export const AI_DOCS = {
  // GPU 租赁价:Ornn OCPI,neocloud 实际成交价按成交量加权,每天美东 0 点结算(见 fetchers/ornnGpu.ts)。
  // 2026-12-03 前用 Computable 挂牌价指数,换掉的原因:挂牌价不跟成交走(当天 H100 挂牌 4.05 vs 成交 2.87)。
  compute: {
    v: 1,
    panes: [
      {
        id: 'p1',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l1',
            series: 'gpuH100',
            scale: 'right',
            color: '#38bdf8',
            title: 'GPU 租赁成交价 · H100 (Ornn OCPI)',
          },
        ],
        desc: [
          '定义:H100(SXM)GPU 租赁成交价,USD/GPU-hour,按成交量加权。',
          '存量算力的基准价,最老的一代,先看这条判断老卡是否开始被抛售。',
          '',
          ORNN_NOTE,
        ].join('\n'),
      },
      {
        id: 'p2',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l2',
            series: 'gpuH200',
            scale: 'right',
            color: '#a78bfa',
            title: 'GPU 租赁成交价 · H200 (Ornn OCPI)',
          },
        ],
        desc: [
          '定义:H200 GPU 租赁成交价,USD/GPU-hour,按成交量加权。',
          '相对 H100 的显存/带宽溢价读法:跟 H100 那条价差比绝对值更有信息量。',
          '',
          ORNN_NOTE,
        ].join('\n'),
      },
      {
        id: 'p3',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l3',
            series: 'gpuB200',
            scale: 'right',
            color: '#fb923c',
            title: 'GPU 租赁成交价 · B200 (Ornn OCPI)',
          },
        ],
        desc: [
          '定义:B200(Blackwell)GPU 租赁成交价,USD/GPU-hour,按成交量加权。',
          '当前主力集群建设/frontier workload 的代表型号,跟 NVDA/CRWV/VRT 相关性最直接。',
          '',
          ORNN_NOTE,
        ].join('\n'),
      },
      {
        id: 'p4',
        stretch: 1,
        scales: [{ id: 'right', side: 'right' }],
        layers: [
          {
            id: 'l4',
            series: 'gpuB300',
            scale: 'right',
            color: '#94a3b8',
            title: 'GPU 租赁成交价 · B300 (Ornn OCPI)',
          },
        ],
        desc: [
          '定义:B300(Blackwell Ultra)GPU 租赁成交价,USD/GPU-hour,按成交量加权。',
          '目前租得到的最新一代(Rubin 2026 下半年才进大云),看新卡溢价还撑不撑得住。',
          '',
          ORNN_NOTE,
        ].join('\n'),
      },
    ],
  },
  // 默认显示用户挑的 5 家(2026-11-27 定);与服务端 AI_CDS 的 core(缺失告警名单)无关,其余在图例里按需点开
  aiCds: curveHistoryDoc({
    family: 'cds',
    shown: ['Oracle', 'Nvidia', 'Intel', 'CoreWeave', 'SoftBank (JPY)'],
    desc: [
      '定义:AI 资本开支巨头 + 甲骨文 + 新云 CoreWeave + SpaceX 的 5Y 单名 CDS 利差(bp)时间走势。',
      '数据:ICE Clear Credit 免费 EOD 结算价,由合约价按标准 CDS 定价(回收率 40%、违约强度恒定)反解成约定 spread,约 ±10~15bp(CoreWeave 为 500bp 票息档)。',
      '利差越高 = 市场定价的违约风险越大;甲骨文因 AI 举债显著高于同类,是 AI 信用风险风向标。',
      '更早的历史(ICE 2026-07-24 起才开始存;CoreWeave 2026-10-15、SpaceX 2026-10-20 起)用 DTCC 公开的成交价补:当天各笔成交的中位数,没成交的日子空着。只补成交够密的那段(之后每个月都至少 8 天有成交),所以各家起点不同:Oracle 2025-08 起,多数 2026 年初到年中起,Apple 不补。和 ICE 重叠期逐日对过,多数公司每天差 1bp 上下;CoreWeave 噪音明显大(约 1%)。',
      'CoreWeave(~1000bp 量级)= 租算力给巨头、自己举债买卡的新云,信贷型脆弱的前线。',
      'SpaceX(默认隐藏,~200bp 量级)= FT 报道 AI 对冲盘集中买 CDS 的七家之一。',
      'SoftBank (JPY)(~500bp 量级)= OpenAI / Stargate 背后的最大举债方。ICE 不清算日本名字,改用 DTCC 公开的成交价:当天各笔成交的中位数,没成交的日子空着(2026 年约六成工作日有点,2025 年约三成)。⚠️ 是日元计价合约(回收率 35%、日元利率换算):比同一家的美元 CDS 读数偏低,和美元那几家比水平时打个折扣,比走势不受影响。',
      '纵轴从 0 起(对齐常见 CDS 图):高度比例 = 真实幅度,不被自动缩放放大。',
    ].join('\n'),
    zeroBase: true,
  }),
} satisfies RegimeDocs;
