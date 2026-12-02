// 地址栏 hash ↔ 停在哪个 tab:#/<视角>/<tab>(内置,id 写在 pages/<视角>/index)、#/c/<视角>/<tab>(看板,id 见 data/dashboard.json);
// 用 hash 不用路径:服务端不用认这些地址,刷新 / 新标签页打开都还是同一个 index.html。
export type Route = { dash: boolean; persp: string; tab?: string };

/** 地址 → 路由;空的、写坏的(% 转义不完整)都是 null(交给调用方回默认页) */
export function parseRoute(hash: string): Route | null {
  try {
    const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const dash = parts[0] === 'c';
    const [persp, tab] = dash ? parts.slice(1) : parts;

    return persp ? { dash, persp, ...(tab && { tab }) } : null;
  } catch {
    return null;
  }
}

/** 路由指的视角 / tab 还在不在。tabsOf:视角 → 它的 tab id 列表,没有这个视角给 undefined */
export function routeExists(r: Route, tabsOf: (dash: boolean, persp: string) => string[] | undefined): boolean {
  const tabs = tabsOf(r.dash, r.persp);

  return !!tabs && (!r.tab || tabs.includes(r.tab));
}

export function routeHash({ dash, persp, tab }: Route): string {
  const parts = [...(dash ? ['c'] : []), persp, ...(tab ? [tab] : [])];

  return `#/${parts.map(encodeURIComponent).join('/')}`;
}
