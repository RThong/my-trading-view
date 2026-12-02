// 指标的参数面板:按指标定义里的参数 schema 自动出(同 TradingView 指标设置的「输入」页由 input.* 声明生成),
// 下面一组勾选框单独显隐各样(同「样式」页每个 plot 的勾)。参数只存改过的;「默认」= 清掉这一项
import { useState } from 'react';
import { clampInput, INDICATORS, inputsOf, type InputSpec, type InputValue } from '../../../../shared/indicators';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import type { Layer } from '../../../views/chartDoc/chartDoc';
import { plotsOf } from '../../../views/chartDoc/layerPoints';
import type { ChartDocActions } from '../hooks/useChartDoc';
import { NumberField } from './NumberField';
import { SeriesSelect } from './SeriesSelect';

type Actions = Pick<ChartDocActions, 'setInput' | 'setPlotHidden'>;

export function IndicatorInputs({ layer, sevenDay, actions }: { layer: Layer; sevenDay: boolean; actions: Actions }) {
  const { id, inputs, hiddenPlots } = layer.indicator!;
  const spec = INDICATORS[id].inputs ?? {};
  const shown = inputsOf(id, inputs, sevenDay);
  const off = new Set(hiddenPlots ?? []);
  const plots = plotsOf(layer, sevenDay);

  return (
    <div className="flex flex-col gap-1.5">
      {Object.keys(spec).length === 0 && <p className="text-neutral-500">{INDICATORS[id].label}:参数固定</p>}
      {Object.entries(spec).map(([k, s]) => (
        <div key={k} className="flex items-center gap-1.5">
          <span className="w-16 shrink-0">{s.title}</span>
          <InputField
            spec={s}
            value={shown[k]}
            fallback={inputsOf(id, {}, sevenDay)[k]}
            onCommit={(v) => actions.setInput(layer.id, k, v)}
          />
          {inputs?.[k] !== undefined && (
            <Button
              variant="ghost"
              size="2xs"
              className="text-neutral-500"
              onClick={() => actions.setInput(layer.id, k, undefined)}
            >
              默认
            </Button>
          )}
        </div>
      ))}
      {/* 只有一样的(成交量)不给勾:藏它 = 藏整个指标,用图层的眼睛 */}
      {plots.length > 1 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-neutral-800 pt-1.5">
          {plots.map((p) => (
            <label key={p.key} className="flex cursor-pointer items-center gap-1">
              <Checkbox
                checked={!off.has(p.key)}
                onCheckedChange={(checked) => actions.setPlotHidden(layer.id, p.key, !checked)}
              />
              <span style={{ color: p.color }}>{p.title}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function InputField({
  spec,
  value,
  fallback,
  onCommit,
}: {
  spec: InputSpec;
  value: InputValue;
  /** 清掉回默认时用的那组(周期框的灰字提示;7×24 图上 EMA 带 365) */
  fallback: InputValue;
  onCommit: (v: InputValue | undefined) => void;
}) {
  if (spec.kind === 'number')
    return <NumberField value={Number(value)} onCommit={(n) => onCommit(clampInput(spec, n))} className="w-16" />;
  if (spec.kind === 'series')
    return <SeriesSelect value={String(value)} onChange={onCommit} placeholder="选一条序列" />;
  return <PeriodsField value={value as number[]} fallback={fallback as number[]} onCommit={onCommit} />;
}

// 周期:逗号分隔,失焦、回车或 Esc 生效;清空 = 回到默认那组。不合法(重复、超范围)由 setIndicatorInput 拒收,框里退回原值
function PeriodsField({
  value,
  fallback,
  onCommit,
}: {
  value: number[];
  fallback: number[];
  onCommit: (v: number[] | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const ns = draft
      .split(/[,，\s]+/)
      .filter(Boolean)
      .map(Number);
    onCommit(draft.trim() === '' ? undefined : ns);
    setDraft(null);
  };

  return (
    <input
      className="h-6 flex-1 rounded border border-neutral-700 bg-neutral-900 px-1.5 text-neutral-200"
      value={draft ?? value.join(', ')}
      placeholder={fallback.join(', ')}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      // Esc 也提交:输入框在弹层里,Esc 关弹层时直接卸载、不触发 blur,不提交草稿就丢了(同 NumberField)
      onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && commit()}
      title="逗号分隔,如 5, 20, 60;清空 = 默认那组"
    />
  );
}
