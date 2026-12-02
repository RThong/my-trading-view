// 看板定义的读取:走 /api/dashboard(本机文件 data/dashboard.json,见 server/routes/dashboard)。只读,页面不往回写。
import { type Dashboard, droppedCount, EMPTY_DASHBOARD, parseDashboard } from './dashboard';

/** warning 非空 = 文件读不到 / 有项格式不对没显示出来(页面上给一条提示) */
export type LoadedDashboard = { store: Dashboard; warning?: string };

export async function loadDashboard(): Promise<LoadedDashboard> {
  try {
    const res = await fetch('/api/dashboard');
    // 先判状态码:接口没起来时 vite 代理回的不是 JSON,先解析会把真原因换成「JSON Parse error」
    if (!res.ok) {
      const error = await res.json().then(
        (b) => b.error,
        () => null,
      );
      return { store: EMPTY_DASHBOARD, warning: `看板没读出来:${error ?? `HTTP ${res.status}`}` };
    }

    const body = await res.json();
    if (body.doc === null) return { store: EMPTY_DASHBOARD };

    const store = parseDashboard(body.doc);
    const dropped = droppedCount(body.doc, store);

    return dropped > 0
      ? { store, warning: `data/dashboard.json 有格式不对的地方,少显示了 ${dropped} 项(视角 / 标签 / 图)` }
      : { store };
  } catch (e) {
    return { store: EMPTY_DASHBOARD, warning: `看板没读出来:${(e as Error).message}` };
  }
}
