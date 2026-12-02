import { useState } from 'react';
import { X } from 'lucide-react';
import { Header } from './components/Header';
import { TabBar } from './components/TabBar';
import { Button } from './components/ui/button';
import { useChoice } from './components/useChoice';
import { PERSPECTIVES } from './perspectives';
import { useOpenInEditor } from './views/chartDoc/openInEditor';
import { useBackGuard } from './hooks/useBackGuard';
import { DashboardTabPage } from './pages/dashboard/DashboardTabPage';
import type { LoadedDashboard } from './pages/dashboard/dashboardFile';
import { useAppNavigation } from './useAppNavigation';
import type { Interval } from './hooks/interval';

// 外壳:Header + 竖 tab(视角)+ 横 tab + keep-alive 内容区。视角/tab 配置见 pages/<视角>/index(perspectives.tsx 组装),
// 导航(内置 + 看板 + 地址栏同步)见 useAppNavigation;看板(data/dashboard.json 定义的视角 / tab,只读)见 pages/dashboard,
// 竖栏里接在内置的下面。
// App 只负责组装与渲染。
export function App({ dashboard }: { dashboard: LoadedDashboard }) {
  const [interval, setInterval] = useState<Interval>('1D');
  const { nav, dash, pickBuiltin, missing, dismissMissing } = useAppNavigation(dashboard);
  const { perspId, persp, activeTab, seen, selectTab } = nav;
  const [ask, choiceDialog] = useChoice();

  // 固定面板点了「在编辑器中打开」:跳到图表编辑页(图由编辑器自己接)
  useOpenInEditor(() => pickBuiltin('editor'));
  // 浏览器后退(触摸板左滑等)先弹窗确认,不直接离开看板
  useBackGuard(ask);

  const builtinKey = dash.persp ? null : `${perspId}:${activeTab}`;

  return (
    <div className="flex h-screen flex-col">
      <Header interval={interval} onIntervalChange={setInterval} />
      <div className="flex flex-1 min-h-0">
        <div className="flex flex-none flex-col gap-1 overflow-y-auto border-r border-neutral-800 px-2 py-3">
          <TabBar tabs={PERSPECTIVES} active={dash.persp ? '' : perspId} onChange={(id) => pickBuiltin(id)} vertical />
          {dash.store.perspectives.length > 0 && (
            <div className="border-t border-neutral-800 pt-1">
              <TabBar
                tabs={dash.store.perspectives}
                active={dash.persp?.id ?? ''}
                onChange={dash.selectPersp}
                vertical
              />
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col min-h-0">
          {dash.persp ? (
            <TabBar tabs={dash.persp.tabs} active={dash.activeTab ?? ''} onChange={dash.selectTab} />
          ) : (
            <TabBar tabs={persp.tabs} active={activeTab} onChange={selectTab} />
          )}
          <main className="relative flex-1 p-4 min-h-0">
            <div className="absolute top-6 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2">
              {/* 看板文件读不到 / 有项没显示:不给关,改好文件刷新才消失 */}
              {dash.warning && (
                <div className="whitespace-nowrap rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-red-400">
                  {dash.warning}
                </div>
              )}
              {missing && (
                <div className="flex items-center gap-2 whitespace-nowrap rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-amber-400">
                  链接里的视角 / 标签不存在(可能已删掉)
                  <Button variant="ghost" size="icon-xs" aria-label="关闭提示" onClick={dismissMissing}>
                    <X />
                  </Button>
                </div>
              )}
            </div>
            <div className="h-full w-full rounded border border-neutral-800 p-3">
              {PERSPECTIVES.flatMap((p) =>
                p.tabs
                  .filter((t) => seen.has(`${p.id}:${t.id}`))
                  .map((t) => {
                    const key = `${p.id}:${t.id}`;
                    // 非活跃的用 hidden 藏起来(实例和状态都还在,只是不渲染像素)。
                    return (
                      <div key={key} className={key === builtinKey ? 'h-full' : 'hidden'}>
                        {t.render(interval)}
                      </div>
                    );
                  }),
              )}
              {dash.store.perspectives.flatMap((p) =>
                p.tabs
                  .map((t) => ({ t, key: `${p.id}:${t.id}` }))
                  .filter(({ key }) => dash.mounted(key))
                  .map(({ t, key }) => (
                    <div key={key} className={key === dash.activeKey ? 'h-full' : 'hidden'}>
                      <DashboardTabPage tab={t} interval={interval} />
                    </div>
                  )),
              )}
              {dash.persp?.tabs.length === 0 && <p className="text-sm text-neutral-500">这个视角还没有标签。</p>}
            </div>
          </main>
        </div>
      </div>
      {choiceDialog}
    </div>
  );
}
