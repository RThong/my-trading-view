import { expect, test } from 'bun:test';
import * as XLSX from 'xlsx';
import { ieDataLink, parseIeData } from './shillerData';

// 按真实 ie_data.xls 的版式(2026-11 实测)造最小样本:第 7 行列名,之后是「年.月」小数日期的数据行
function book(header: unknown[], data: unknown[][]) {
  const rows: unknown[][] = [[], ['Stock Market Data…'], [], [], [], [], [], header, ...data];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Data');
  return XLSX.write(wb, { type: 'buffer', bookType: 'biff8' }) as Buffer;
}
const HEADER = [
  'Date',
  'P',
  'D',
  'E',
  'CPI',
  'Fraction',
  'Rate GS10',
  'Price',
  'Dividend',
  'Price',
  'Earnings',
  'Earnings',
  'CAPE',
];
function row(date: number, p: number, cape: unknown) {
  return [date, p, null, null, 300, null, 4, p, null, p, null, null, cape];
}

test('parseIeData:「年.月」小数日期(2025.1 = 10 月)、CAPE 为 NA 记 null', () => {
  const rows = parseIeData(
    book(HEADER, [
      row(1871.01, 4.44, 'NA'),
      row(2025.09, 6584, 38.58),
      row(2025.1, 6735.7, 39.2),
      row(2025.11, 6740.9, 39.15),
    ]),
  );

  expect(rows).toEqual([
    { date: '1871-01-01', price: 4.44, cape: null },
    { date: '2025-09-01', price: 6584, cape: 38.58 },
    { date: '2025-10-01', price: 6735.7, cape: 39.2 },
    { date: '2025-11-01', price: 6740.9, cape: 39.15 },
  ]);
});

test('parseIeData:列名对不上 / 日期乱序 → 抛错(别把别的列当 CAPE)', () => {
  expect(() => parseIeData(book(HEADER.with(12, 'TR CAPE'), [row(2025.09, 6584, 38.58)]))).toThrow('表头对不上');
  expect(() => parseIeData(book(HEADER.with(2, 'Div'), [row(2025.09, 6584, 38.58)]))).toThrow('表头对不上');
  expect(() => parseIeData(book(HEADER, [row(2025.1, 1, 1), row(2025.09, 1, 1)]))).toThrow('日期列解析异常');
  expect(() => parseIeData(book(HEADER, [row(2025.09, 6584, 'NA')]))).toThrow('CAPE 列一个数都没有');
});

test('ieDataLink:主页里协议相对的 blobby 链接补成 https,带 ver 参数原样保留', () => {
  const html =
    '<a href="//img1.wsimg.com/blobby/go/x/downloads/y/ie_data.xls?ver=1794837439406">Download</a>' +
    '<a href="//img1.wsimg.com/blobby/go/x/downloads/z/Fig3-1%20(1).xls?ver=1">Fig</a>';

  expect(ieDataLink(html)).toBe('https://img1.wsimg.com/blobby/go/x/downloads/y/ie_data.xls?ver=1794837439406');
  expect(ieDataLink('<p>no link</p>')).toBeNull();
});
