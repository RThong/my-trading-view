import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { migrate } from '../storage/db';
import { getMarketSeries } from '../storage/repository';
import { updateOrnnGpu } from './ornnGpuSnapshot';

const TODAY = '2026-12-03';

function freshDb() {
  const db = new Database(':memory:');
  migrate(db);
  return db;
}

describe('updateOrnnGpu', () => {
  it('四个型号写进 ORNN_{sku};最新点落后两天(源正常滞后)不算问题', async () => {
    const db = freshDb();
    const { total, problems } = await updateOrnnGpu(db, async () => [{ date: '2026-12-01', value: 2.87 }], TODAY);

    expect(total).toBe(4);
    expect(problems).toEqual([]);
    expect(getMarketSeries(db, 'ORNN_H100')).toEqual([{ date: '2026-12-01', value: 2.87 }]);
    expect(getMarketSeries(db, 'ORNN_B300')).toEqual([{ date: '2026-12-01', value: 2.87 }]);
    db.close();
  });

  it('抓失败 / 没数据 / 停更各写各的原因,一个型号的报错不吞掉别的型号的停更', async () => {
    const db = freshDb();
    const { problems } = await updateOrnnGpu(
      db,
      async (sku) => {
        if (sku === 'H200') throw new Error('503');
        if (sku === 'B300') return [];
        return [{ date: sku === 'B200' ? '2026-11-29' : '2026-11-30', value: 1 }];
      },
      TODAY,
    );

    expect(problems).toEqual([
      'H200: 抓取报错 503',
      'B200: 最新 2026-11-29,落后 4 天,源可能停更',
      'B300: 源没给数据(版式变了或型号下架?)',
    ]);
    // 停更的旧值照写,其它型号照常写
    expect(getMarketSeries(db, 'ORNN_B200')).toEqual([{ date: '2026-11-29', value: 1 }]);
    expect(getMarketSeries(db, 'ORNN_H100').length).toBe(1);
    db.close();
  });
});
