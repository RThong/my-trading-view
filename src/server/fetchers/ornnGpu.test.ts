import { describe, expect, it } from 'bun:test';
import { fetchOrnnDaily, parseOrnnHistory } from './ornnGpu';

describe('parseOrnnHistory', () => {
  it('时间戳美东 0 点(04Z / 05Z)取 UTC 日期,按日期升序', () => {
    const body = {
      success: true,
      data: [
        { timestamp: '2026-12-01T05:00:00.000Z', index_value: 2.87 },
        { timestamp: '2026-09-03T04:00:00.000Z', index_value: 2.83 },
      ],
    };
    expect(parseOrnnHistory(body, 'H100')).toEqual([
      { date: '2026-09-03', value: 2.83 },
      { date: '2026-12-01', value: 2.87 },
    ]);
  });

  it('版式不对或有行解析不出就抛,不悄悄丢点', () => {
    expect(() => parseOrnnHistory({ success: false }, 'H100')).toThrow('版式不对');
    expect(() =>
      parseOrnnHistory({ success: true, data: [{ timestamp: '2026-12-01T05:00:00.000Z' }] }, 'H100'),
    ).toThrow('解析不出');
    expect(() =>
      parseOrnnHistory({ success: true, data: [{ timestamp: '2026-12-01T05:00:00.000Z', index_value: 0 }] }, 'H100'),
    ).toThrow('解析不出');
    // 时刻不是美东 0 点 = 结算规则变了,UTC 日期未必是结算日
    expect(() =>
      parseOrnnHistory({ success: true, data: [{ timestamp: '2026-12-01T17:00:00.000Z', index_value: 2.9 }] }, 'H100'),
    ).toThrow('解析不出');
  });
});

describe('fetchOrnnDaily', () => {
  it('URL 用源的型号原文(H100 → H100 SXM);非 2xx 抛错', async () => {
    const urls: string[] = [];
    const ok = async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ success: true, data: [] }));
    };
    await fetchOrnnDaily('H100', ok);
    expect(urls).toEqual(['https://data.ornn.com/api/public-index/gpu/H100%20SXM/index-history']);

    const notFound = async () => new Response('{}', { status: 404 });
    await expect(fetchOrnnDaily('B300', notFound)).rejects.toThrow('404');
  });
});
