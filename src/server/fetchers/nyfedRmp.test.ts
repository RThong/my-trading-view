import { describe, expect, it } from 'bun:test';
import { fetchRmpPlans, parseRmpPlans } from './nyfedRmp';

// 按页面原样:表头「Operation Period Details」之后一行一期,第一格期间、第二格一句话
function page(rows: [string, string][]) {
  const trs = rows.map(
    ([period, text]) => `<tr><td><p>${period}</p></td><td><p>${text}</p></td><td>Schedule</td></tr>`,
  );
  return `<h3>Operation Period Details</h3><table><tr><th>Period</th><th>Planned</th></tr>${trs.join('')}</table>`;
}

const ROWS: [string, string][] = [
  [
    '11/16/2026 -\n12/11/2026',
    'The Desk plans to conduct approximately $14.0 billion in reinvestment purchases and no reserve management purchases over the noted monthly period.',
  ],
  [
    '10/15/2026 - 11/13/2026',
    'The Desk plans to conduct approximately $17.6 billion in reinvestment purchases and an additional approximately $10 billion in reserve management purchases over the noted monthly period.',
  ],
  [
    '11/17/2025 - 12/11/2025',
    'The Desk will not conduct any Treasury securities operations over the monthly period from 11/17/25 to 12/11/25.',
  ],
  [
    '10/15/2025 - 11/14/2025',
    'The Desk plans to conduct small value operations of approximately $150 million over the monthly period.',
  ],
  // QE 时期(2022-10 之前)的句式不认也不抛:直接跳过
  ['2/14/2022 - 3/11/2022', 'The Desk plans to purchase approximately $20 billion over the monthly period.'],
];

describe('parseRmpPlans', () => {
  it('四种句式各解析对,升序,跳过 2022-10 之前', () => {
    expect(parseRmpPlans(page(ROWS))).toEqual([
      { start: '2025-10-15', end: '2025-11-14', reinvest: 0, rmp: 0 },
      { start: '2025-11-17', end: '2025-12-11', reinvest: 0, rmp: 0 },
      { start: '2026-10-15', end: '2026-11-13', reinvest: 17.6, rmp: 10 },
      { start: '2026-11-16', end: '2026-12-11', reinvest: 14, rmp: 0 },
    ]);
  });

  it('新句式认不出 → 抛,不补 0', () => {
    const html = page([['12/14/2026 - 1/14/2027', 'The Desk plans to buy roughly $5 billion of bills.'], ...ROWS]);
    expect(() => parseRmpPlans(html)).toThrow('12/14/2026');
  });

  it('期间格式变了(两位年份 / 换破折号)→ 抛,不悄悄跳过', () => {
    expect(() => parseRmpPlans(page([['12/14/26 - 1/14/27', ROWS[0][1]], ...ROWS]))).toThrow('12/14/26');
    expect(() => parseRmpPlans(page([['12/14/2026 – 1/14/2027', ROWS[0][1]], ...ROWS]))).toThrow('12/14/2026');
  });

  it('期间改成英文月份 / 首格空了 → 抛', () => {
    expect(() => parseRmpPlans(page([['Dec 14, 2026 - Jan 14, 2027', ROWS[0][1]], ...ROWS]))).toThrow('Dec 14');
    expect(() => parseRmpPlans(page([['', ROWS[0][1]], ...ROWS]))).toThrow('期间格式');
  });

  it('2020 年的单日行(旧格式)照样跳过', () => {
    expect(
      parseRmpPlans(page([...ROWS, ['3/23/2020', 'The Desk plans to purchase approximately $75.0 billion.']])),
    ).toHaveLength(4);
  });

  it('记 0 的句子组合了别的金额 → 抛', () => {
    const mixed = `${ROWS[3][1]} and approximately $5 billion in reserve management purchases.`;
    expect(() => parseRmpPlans(page([['12/14/2026 - 1/14/2027', mixed], ...ROWS]))).toThrow('没吃进去');
  });

  it('非零句子里多出一笔 $… billion → 抛(只取第一组会偏小)', () => {
    const two = `${ROWS[1][1]} plus approximately $5 billion in reserve management purchases of coupons.`;
    expect(() => parseRmpPlans(page([['12/14/2026 - 1/14/2027', two], ...ROWS]))).toThrow('没吃进去');
  });

  it('非零那期之后空一个月 → 抛;前一期是 0 的空当放过', () => {
    const buy = ROWS[1][1];
    expect(() =>
      parseRmpPlans(
        page([
          ['9/15/2026 - 10/14/2026', ROWS[0][1]],
          ['7/14/2026 - 8/13/2026', buy],
        ]),
      ),
    ).toThrow('空当');
    expect(
      parseRmpPlans(
        page([
          ['9/15/2026 - 10/14/2026', buy],
          ['7/14/2026 - 8/13/2026', ROWS[2][1]],
        ]),
      ),
    ).toHaveLength(2);
  });

  it('两期重叠 → 抛', () => {
    const html = page([['11/1/2026 - 11/20/2026', ROWS[2][1]], ...ROWS]);
    expect(() => parseRmpPlans(html)).toThrow('重叠');
  });

  it('找不到表 → 抛', () => {
    expect(() => parseRmpPlans('<html>maintenance</html>')).toThrow('找不到计划表');
  });
});

describe('fetchRmpPlans', () => {
  const fake = () => Promise.resolve(new Response(page(ROWS))) as Promise<Response>;

  it('每期一点落在起始日', async () => {
    const out = await fetchRmpPlans(fake, new Date('2026-12-03T00:00:00Z'));
    expect(out.rmp.at(-2)).toEqual({ date: '2026-10-15', value: 10 });
    expect(out.reinvest.at(-1)).toEqual({ date: '2026-11-16', value: 14 });
  });

  it('最新一期起始日超过 45 天 → 当停更抛', async () => {
    await expect(fetchRmpPlans(fake, new Date('2027-02-01T00:00:00Z'))).rejects.toThrow('停更');
  });
});
