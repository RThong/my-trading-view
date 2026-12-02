import { describe, expect, test } from 'bun:test';
import { parseRoute, routeExists, routeHash } from './route';

describe('parseRoute', () => {
  test('内置 / 看板,tab 可省', () => {
    expect(parseRoute('#/options/skew')).toEqual({ dash: false, persp: 'options', tab: 'skew' });
    expect(parseRoute('#/c/a1b2c3d4/e5f6a7b8')).toEqual({ dash: true, persp: 'a1b2c3d4', tab: 'e5f6a7b8' });
    expect(parseRoute('#/c/a1b2c3d4')).toEqual({ dash: true, persp: 'a1b2c3d4' });
    expect(parseRoute('#/credit')).toEqual({ dash: false, persp: 'credit' });
  });

  test('多出来的段忽略(旧链接里的编辑段)', () => {
    expect(parseRoute('#/c/p1/t1/b1')).toEqual({ dash: true, persp: 'p1', tab: 't1' });
    expect(parseRoute('#/options/skew/b1')).toEqual({ dash: false, persp: 'options', tab: 'skew' });
  });

  test('空的 / 只有 c / 写坏的转义 → null', () => {
    expect(parseRoute('')).toBeNull();
    expect(parseRoute('#/')).toBeNull();
    expect(parseRoute('#/c')).toBeNull();
    expect(parseRoute('#/%E0%A4%A')).toBeNull();
  });
});

test('routeExists:视角在、tab 省略或在才算', () => {
  const tabsOf = (dash: boolean, persp: string) => (!dash && persp === 'credit' ? ['credit', 'lev'] : undefined);

  expect(routeExists({ dash: false, persp: 'credit' }, tabsOf)).toBe(true);
  expect(routeExists({ dash: false, persp: 'credit', tab: 'lev' }, tabsOf)).toBe(true);
  expect(routeExists({ dash: false, persp: 'credit', tab: 'nope' }, tabsOf)).toBe(false);
  expect(routeExists({ dash: true, persp: 'credit' }, tabsOf)).toBe(false);
});

test('routeHash 与 parseRoute 互逆', () => {
  const routes = [
    { dash: false, persp: 'options', tab: 'skew' },
    { dash: true, persp: 'p 1', tab: '中文/斜杠' },
    { dash: true, persp: 'p1' },
  ];

  routes.forEach((r) => {
    expect(parseRoute(routeHash(r))).toEqual(r);
  });
});
