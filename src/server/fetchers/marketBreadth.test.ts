import { describe, expect, test } from 'bun:test';
import { parseBreadth, parseSectorPct200 } from './marketBreadth';

function row(date: string, extra: Record<string, unknown> = {}) {
  return {
    date,
    members: 101,
    missing: 0,
    above_50dma: 48,
    above_200dma: 49,
    pct_above_50dma: 47.52,
    pct_above_200dma: 48.51,
    new_high_52w: 0,
    new_low_52w: 0,
    advancers: 73,
    decliners: 28,
    unchanged: 0,
    up_volume: 1252366200,
    down_volume: 375567800,
    ...extra,
  };
}

describe('parseBreadth', () => {
  test('原样取行', () => {
    const rows = parseBreadth([row('2026-11-30'), row('2026-12-01')], 'ndx100');

    expect(rows.map((r) => r.pct_above_200dma)).toEqual([48.51, 48.51]);
  });

  test('不是数组 / 坏行 / 不存在的日期 / 不升序 → 抛错,且报的是带文件名的坏行', () => {
    expect(() => parseBreadth({}, 'sp500')).toThrow('不是非空数组');
    expect(() => parseBreadth([], 'sp500')).toThrow('不是非空数组');
    expect(() => parseBreadth([row('2026-12-01', { advancers: null })], 'sp500')).toThrow('sp500:坏行');
    expect(() => parseBreadth([row('2026-02-30')], 'sp500')).toThrow('sp500:坏行');
    // 13 月:不能抛 RangeError('Invalid Date'),要报坏行
    expect(() => parseBreadth([row('2026-13-01')], 'sp500')).toThrow('sp500:坏行');
    expect(() => parseBreadth([row('2026-12-01'), row('2026-12-01')], 'sp500')).toThrow('严格升序');
  });
});

describe('parseSectorPct200', () => {
  const HEAD =
    'date,sector,members,missing,above_50dma,above_200dma,pct_above_50dma,pct_above_200dma,new_high_52w,new_low_52w,advancers,decliners,unchanged,up_volume,down_volume';
  const line = (date: string, sector: string, pct: string) => `${date},${sector},20,0,10,11,50,${pct},0,0,10,10,0,1,1`;

  test('只取 pct_above_200dma,按行业分组,丢掉 from 之前的行', () => {
    const csv = [
      HEAD,
      line('2017-12-29', 'Energy', '1'),
      line('2018-01-02', 'Energy', '55'),
      line('2018-01-02', 'Technology', '50'),
      line('2018-01-03', 'Energy', '56.5'),
    ].join('\n');
    const m = parseSectorPct200(`${csv}\n`, '2018-01-01');

    expect(m.get('Energy')).toEqual([
      { date: '2018-01-02', value: 55 },
      { date: '2018-01-03', value: 56.5 },
    ]);
    expect(m.get('Technology')).toEqual([{ date: '2018-01-02', value: 50 }]);
  });

  test('表头变了 / 坏行 / 同一行业同一天重复 → 抛错', () => {
    expect(() => parseSectorPct200(`date,sector\n${line('2018-01-02', 'Energy', '1')}`, '2018-01-01')).toThrow(
      '表头变了',
    );
    expect(() => parseSectorPct200(`${HEAD}\n${line('2018-01-02', 'Energy', '')}`, '2018-01-01')).toThrow('坏行');
    expect(() => parseSectorPct200(`${HEAD}\n${line('2018-13-02', 'Energy', '1')}`, '2018-01-01')).toThrow('坏行');
    const dup = [HEAD, line('2018-01-02', 'Energy', '1'), line('2018-01-02', 'Energy', '2')].join('\n');
    expect(() => parseSectorPct200(dup, '2018-01-01')).toThrow('Energy 的日期不是严格升序');
  });
});
