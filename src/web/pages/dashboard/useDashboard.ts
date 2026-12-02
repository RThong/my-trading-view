// 看板的导航状态(当前视角、每个视角停在哪个横 tab、keep-alive)。看板内容只读,来自 data/dashboard.json(见 dashboardFile)。
// 和内置 tab 的 usePerspectiveNavigation 各管各的:perspId 为 null = 当前在内置视角上。
import { useEffect, useState } from 'react';
import type { LoadedDashboard } from './dashboardFile';

/** initial = 打开页面时地址栏里的看板视角(见 useHashRoute);文件里没有就停在内置视角 */
export function useDashboard({ store, warning }: LoadedDashboard, initial?: { persp: string; tab?: string }) {
  const [perspId, setPerspId] = useState<string | null>(() =>
    initial && store.perspectives.some((p) => p.id === initial.persp) ? initial.persp : null,
  );
  // 每个视角记住上次停的横 tab,切回来不跳回第一个(记的那个不在了,activeTab 会退到第一个)
  const [tabByPersp, setTabByPersp] = useState<Record<string, string>>(() =>
    initial?.tab ? { [initial.persp]: initial.tab } : {},
  );
  // keep-alive:看过的横 tab 一直挂着(切回来图的缩放等都还在)。键 = 视角 id:tab id —— 文件是手写的,
  // 不同视角各有一个同名 tab(如 overview)很正常,只按 tab id 记会两边一起显示
  const [seen, setSeen] = useState<Set<string>>(() => new Set());

  const persp = store.perspectives.find((p) => p.id === perspId) ?? null;
  const tab = persp && (persp.tabs.find((t) => t.id === tabByPersp[persp.id]) ?? persp.tabs[0]);
  const activeTab = tab?.id;
  const activeKey = persp && tab ? `${persp.id}:${tab.id}` : null;

  useEffect(() => {
    if (activeKey) setSeen((s) => (s.has(activeKey) ? s : new Set(s).add(activeKey)));
  }, [activeKey]);

  return {
    store,
    /** 文件读不到 / 有项没显示出来,null = 正常 */
    warning: warning ?? null,
    persp,
    activeTab,
    /** 当前横 tab 的键(视角 id:tab id),内容区按它显示 */
    activeKey,
    /** 这个横 tab(键同上)要不要挂着(看过的,或当前这个) */
    mounted: (key: string) => seen.has(key) || key === activeKey,
    selectPersp: setPerspId,
    /** 按 id 跳过去(地址栏改了时);视角不在文件里就不动 */
    open: (id: string, tabId?: string) => {
      if (!store.perspectives.some((p) => p.id === id)) return;

      setPerspId(id);
      if (tabId) setTabByPersp((m) => ({ ...m, [id]: tabId }));
    },
    selectTab: (tabId: string) => persp && setTabByPersp((m) => ({ ...m, [persp.id]: tabId })),
    /** 回到内置视角 */
    leave: () => setPerspId(null),
  };
}
