// 外壳的导航:内置视角(usePerspectiveNavigation)+ 看板视角(pages/dashboard 的 useDashboard)+ 地址栏同步(useHashRoute)。
// 打开 / 刷新时读一次地址定起点;当前位置写回地址;地址栏改了就跳;链接里的视角 / tab 不在了给一条提示。
import { useState } from 'react';
import { PERSPECTIVES } from './perspectives';
import { parseRoute, type Route, routeExists, routeHash } from './hooks/route';
import { useHashRoute } from './hooks/useHashRoute';
import { usePerspectiveNavigation } from './hooks/usePerspectiveNavigation';
import type { LoadedDashboard } from './pages/dashboard/dashboardFile';
import { useDashboard } from './pages/dashboard/useDashboard';

export function useAppNavigation(loaded: LoadedDashboard) {
  const [initial] = useState(() => parseRoute(location.hash));
  const nav = usePerspectiveNavigation(PERSPECTIVES, initial?.dash ? undefined : (initial ?? undefined));
  const dash = useDashboard(loaded, initial?.dash ? initial : undefined);

  const here: Route = dash.persp
    ? { dash: true, persp: dash.persp.id, tab: dash.activeTab ?? undefined }
    : { dash: false, persp: nav.perspId, tab: nav.activeTab };
  const tabsOf = (isDash: boolean, id: string) =>
    isDash
      ? dash.store.perspectives.find((p) => p.id === id)?.tabs.map((t) => t.id)
      : PERSPECTIVES.find((p) => p.id === id)?.tabs.map((t) => t.id);
  // 链接里的视角 / tab 不在了(删了、改了 id):打开时退回默认页、页内跳转时不动
  const [missing, setMissing] = useState(() => initial !== null && !routeExists(initial, tabsOf));

  const pickBuiltin = (id: string, tab?: string) => {
    dash.leave();
    nav.open(id, tab);
  };

  useHashRoute(routeHash(here), (r) => {
    if (!routeExists(r, tabsOf)) return setMissing(true);

    setMissing(false);
    if (r.dash) dash.open(r.persp, r.tab);
    else pickBuiltin(r.persp, r.tab);
  });

  return { nav, dash, pickBuiltin, missing, dismissMissing: () => setMissing(false) };
}
