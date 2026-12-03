import { resolve } from 'node:path';
import { optionUnderlyings } from '../shared/marketCatalog';

export const PROJECT_ROOT = resolve(import.meta.dirname, '..', '..');
export const DB_PATH = resolve(PROJECT_ROOT, 'data', 'mtv.db');

/** 保留的最早交易日。回填和过滤逻辑默认以此为准(更早的数据意义不大);例外:ETF 现货见 PRICE_HISTORY_START_DATE。 */
export const HISTORY_START_DATE = '2018-01-01';

/**
 * FRED 宏观月 / 季频(通胀、就业、GDP)的展示起点:要能回看 1995–2004 科网泡沫那一轮(用户 2026-11-23 定)。
 * 数据量可忽略。报警分位不受影响,仍按 2018 起(alertRules 的 PCTL_SINCE)。
 */
export const MACRO_HISTORY_START_DATE = '1995-01-01';

/**
 * 「从源头首日起拉」的哨兵起点:给支持日期下限的读时现拉源当 since(Yahoo 不收 1970 前,用 new Date(0))。
 * 2026-12-03 起利率 / 仓位 / 日本 / 能源等源都放到全历史(用户定);报警分位仍按 2018 起(PCTL_SINCE)。
 */
export const FROM_SOURCE = '1776-07-04';

/**
 * ETF 现货(server/live/market 读时现拉,算 VRP 等)的起始日:拉到上市日(SPY 1993,早于它的日期 Yahoo 自然不回)。
 * 单独于 HISTORY_START_DATE:K 线长周期均线要够长的历史才收敛 —— 周线 EMA365 只从 2018 起算,
 * 2026-09 比全历史低 8.9(498.5 vs 507.4)。只 Yahoo 一次请求,数据量可忽略。
 */
export const PRICE_HISTORY_START_DATE = '1993-01-01';

/**
 * 季节 z 的基准期年数(`analytics/seasonalZ` 往前取几年的同期样本)。
 *
 * `seasonalZ` 的 `years` **刻意没有默认值**(类型上必填),就是为了逼调用方从这里取,
 * 免得各处各写一个 5、改一处就静默失配。EIA 2026-12-03 起整段拉全历史,不再按它垫拉取窗口。
 */
export const SEASONAL_BASELINE_YEARS = 5;
// ⚠️ 改这个数要连带改对外序列名(`refUtilZ5y` / `distStocksZ5y` … 把 5 写进了名字),否则名字会说谎。

// 期权 / 价格标的白名单均由标的目录(src/shared/marketCatalog)派生,改一处即全局生效。
// cboe:个股/ETF 用普通代码(SPY);指数沿用 moomoo 时代的双点格式(.VIX,库里的键),fetcher 换成 CBOE 的 `_VIX`。
// deribit:加密标的(BTC)。none:仅价格序列(XLP=必需消费 ETF,攻防指标的防御腿)。
export const OPTIONS_UNDERLYINGS = optionUnderlyings('cboe');
export const DERIBIT_UNDERLYINGS = optionUnderlyings('deribit');
export const ALL_OPTION_UNDERLYINGS = [...OPTIONS_UNDERLYINGS, ...DERIBIT_UNDERLYINGS];
