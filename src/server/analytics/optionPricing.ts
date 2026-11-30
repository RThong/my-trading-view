// 期权定价小工具:正态 CDF(fxImpliedVol 用)与 Black-76 远期 delta(deribitOptions 用)。
// 美式二叉树反解 IV 原给 moomoo 的 TLT 历史重算用,2026-11-30 切 CBOE 后删掉,要用从 git 历史找回。

/** 标准正态 CDF(Abramowitz-Stegun 7.1.26 近似 erf,误差 < 1.5e-7)。 */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x / Math.SQRT2));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-(x * x) / 2);
  return 0.5 * (1 + Math.sign(x) * y);
}

/**
 * Black-76 远期 delta(不贴现):call = N(d1),put = N(d1) − 1。F = 同到期远期价,T 年,vol 小数。
 * Deribit 的 greeks.delta 就是这个口径(2026-11-21 对 31 个合约:与 ticker 给的最大差 0.003,多是两次请求间价格在动)。
 */
export function black76Delta(o: { F: number; K: number; T: number; vol: number; call: boolean }): number {
  const { F, K, T, vol, call } = o;
  const d1 = (Math.log(F / K) + 0.5 * vol * vol * T) / (vol * Math.sqrt(T));
  return call ? normCdf(d1) : normCdf(d1) - 1;
}
