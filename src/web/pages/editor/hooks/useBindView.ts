// 自建 tab 编辑页:把「当场读横轴区间」的函数交给存图的一方(见 DocStore.bindView),点完成时读、写进 range。
// 不走 useVisibleRange 的防抖:拖完立刻点完成也要是新的区间
import { type RefObject, useEffect, useRef } from 'react';
import type { IChartApi } from 'lightweight-charts';
import { fmtDate } from '../../../chart/core';
import type { LayerData } from '../../../views/chartDoc/layerPoints';
import type { ViewRange } from '../../../views/chartDoc/chartDoc';
import { latestIso } from '../../../../shared/calc/isoDate';

export function useBindView(
  chartRef: RefObject<IChartApi | null>,
  data: Record<string, LayerData>,
  bindView: ((read: () => ViewRange | undefined) => void) | undefined,
) {
  const dataEnds = Object.values(data).flatMap((d) => (d.display.length ? [d.display.at(-1)!.time] : []));
  const latest = dataEnds.length ? latestIso(dataEnds) : undefined;
  const latestRef = useRef(latest);

  useEffect(() => {
    latestRef.current = latest;
  }, [latest]);

  useEffect(() => {
    bindView?.(() => {
      const end = latestRef.current;
      // lw 在数据改动的那一刻换算日期可能抛(见 useVisibleRange);读不到就不改 range,别让「完成」整个失败
      const r = (() => {
        try {
          return end ? chartRef.current?.timeScale().getVisibleRange() : null;
        } catch {
          return null;
        }
      })();
      if (!end || !r) return undefined;

      const from = fmtDate(r.from);
      const to = fmtDate(r.to);

      // 右缘到了最新数据 = 不写止日,以后有新数据跟着走
      return to >= end ? { from } : { from, to };
    });
  }, [bindView, chartRef]);
}
