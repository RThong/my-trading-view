import { expect, test } from 'bun:test';
import { capeDaily } from './capeDaily';

test('capeDaily:当月 CAPE × 当日价 ÷ 当月均价;文件之后沿用最后一个月;中间缺月 / CAPE 为空不出点', () => {
  const monthly = [
    { date: '2026-08-01', price: 100, cape: 40 },
    { date: '2026-09-01', price: 200, cape: null },
    { date: '2026-10-01', price: 50, cape: 25 },
  ];
  const daily = [
    { date: '2026-07-31', value: 90 }, // 文件里没有 7 月
    { date: '2026-08-03', value: 110 },
    { date: '2026-09-01', value: 210 }, // 9 月 CAPE 为空
    { date: '2026-10-01', value: 50 },
    { date: '2026-11-02', value: 60 }, // 文件之后:沿用 10 月的 CAPE ÷ 均价
  ];

  expect(capeDaily(monthly, daily)).toEqual([
    { date: '2026-08-03', value: 44 },
    { date: '2026-10-01', value: 25 },
    { date: '2026-11-02', value: 30 },
  ]);
});
