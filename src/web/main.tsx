import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadDashboard } from './pages/dashboard/dashboardFile';
import { applyRenderTheme, RenderPage } from './pages/editor/RenderPage';
import './styles.css';

// /render = 命令行出图用的单图页(见 pages/editor/RenderPage),其余都是看板
const render = location.pathname === '/render';
if (render) applyRenderTheme();

const root = createRoot(document.getElementById('root')!);

// 看板先读完文件再挂(本机接口,几毫秒):地址栏里的看板视角要在首屏就能认出来
if (render)
  root.render(
    <StrictMode>
      <RenderPage />
    </StrictMode>,
  );
else
  loadDashboard().then((dashboard) =>
    root.render(
      <StrictMode>
        <App dashboard={dashboard} />
      </StrictMode>,
    ),
  );
