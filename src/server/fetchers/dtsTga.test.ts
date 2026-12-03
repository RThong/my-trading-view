import { describe, expect, it } from 'bun:test';
import { parseTga } from './dtsTga';

function row(record_date: string, account_type: string, open: string | null, close: string | null) {
  return {
    record_date,
    account_type,
    open_today_bal: open,
    close_today_bal: close,
  };
}

describe('parseTga', () => {
  it('三代账户名各取对的字段,百万 → 十亿,升序', () => {
    const out = parseTga([
      row('2026-11-30', 'Treasury General Account (TGA) Opening Balance', '965602', null),
      row('2026-11-30', 'Treasury General Account (TGA) Closing Balance', '1031763', null),
      row('2021-10-01', 'Treasury General Account (TGA)', '215160', '132452'),
      row('2021-09-30', 'Federal Reserve Account', '173745', '215160'),
      row('2021-09-30', 'Short-Term Cash Investments (Table V)', '0', '0'),
    ]);

    expect(out).toEqual([
      { date: '2021-09-30', value: 215.16 },
      { date: '2021-10-01', value: 132.452 },
      { date: '2026-11-30', value: 1031.763 },
    ]);
  });

  it('一行都认不出 → 抛(账户名又改了)', () => {
    expect(() => parseTga([row('2027-01-02', 'TGA Ending Balance', '1', null)])).toThrow('一行都没认出来');
  });

  it('旧历史认得出、最新一天改名 → 抛(不悄悄停更)', () => {
    expect(() =>
      parseTga([
        row('2026-11-30', 'Treasury General Account (TGA) Closing Balance', '1031763', null),
        row('2026-12-01', 'TGA Ending Balance', '942107', null),
      ]),
    ).toThrow('2026-12-01');
  });

  it('同一天两个不同余额 → 抛', () => {
    expect(() =>
      parseTga([
        row('2022-06-01', 'Treasury General Account (TGA)', '1', '500000'),
        row('2022-06-01', 'Treasury General Account (TGA) Closing Balance', '600000', null),
      ]),
    ).toThrow('2022-06-01');
  });
});
