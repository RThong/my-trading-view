import { describe, expect, test } from 'bun:test';
import { excessCapeYield } from './ecy';

describe('excessCapeYield', () => {
  test('100/CAPE 减同月实际利率日均;无实际利率的月份不出点', () => {
    const cape = [
      { date: '2025-01-01', value: 40 },
      { date: '2025-02-01', value: 25 },
      { date: '2025-03-01', value: 40 }, // 当月 multpl 有「1 日」与「当天」两行,都配当月至今日均
      { date: '2025-03-14', value: 50 },
    ];
    const real = [
      { date: '2025-01-02', value: 2 },
      { date: '2025-01-31', value: 2.5 },
      { date: '2025-03-03', value: 1 },
    ];

    expect(excessCapeYield(cape, real)).toEqual([
      { date: '2025-01-01', value: 2.5 - 2.25 },
      { date: '2025-03-01', value: 2.5 - 1 },
      { date: '2025-03-14', value: 2 - 1 },
    ]);
  });
});
