import { lazy } from 'react';
import { LazyBoundary } from '../../components/LazyBoundary';
import type { Interval } from '../../hooks/interval';
import type { Perspective } from '../tabs';

// 图表编辑器懒加载:不进首屏包,用到才拉。
const ChartEditorPage = lazy(() => import('./ChartEditorPage').then((m) => ({ default: m.ChartEditorPage })));

/** 懒加载的编辑器 */
export function ChartEditor({ interval }: { interval: Interval }) {
  return (
    <LazyBoundary fallback={<p className="text-sm text-neutral-500">加载中…</p>}>
      <ChartEditorPage interval={interval} />
    </LazyBoundary>
  );
}

// 自由组图:空白图上挑现有序列、分格叠放。单视图,无横 tab。
export const EDITOR: Perspective = {
  id: 'editor',
  label: '图表编辑',
  tabs: [{ id: 'editor', label: '图表编辑', render: (interval) => <ChartEditor interval={interval} /> }],
};
