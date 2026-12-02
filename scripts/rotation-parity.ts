// 一次性对账:「轮动阶段」指标(shared/indicators/rotationPhase 的 ROTATION_PHASE,前端现算)与服务端 /api/regime 的 8 条 rp* 序列逐日比。
//   bun scripts/rotation-parity.ts [端口]
// 要在有 HY 利差全历史的那台电脑(家里)跑:公司空库没有 hyOas,服务端 rp* 是 unavailable。美股休市时跑(盘中两边最后一根不同步)。
// dev server 要开着。对完一致就可以删掉这个脚本(第三版方案 docs/pine-like-indicators-v3-plan.md Task 3 Step 4)。
import { INDICATORS, inputsOf } from '../src/shared/indicators';

type Row = { date: string; value: number };
type Pt = { time: string; value: number };

const port = process.argv[2] ?? process.env.API_PORT ?? '3000';
const base = `http://localhost:${port}`;
const regime = (await (await fetch(`${base}/api/regime`)).json()) as { series: Record<string, Row[] | undefined> };

function ref(key: string): Row[] {
  const rows = regime.series[key];
  if (!rows) throw new Error(`服务端没有 ${key}(公司空库缺 hyOas 时整组 unavailable,要回家跑)`);
  return rows;
}
async function yahoo(sym: string): Promise<Pt[]> {
  const res = (await (await fetch(`${base}/api/yahoo/history/${sym}`)).json()) as {
    points: { date: string; close: number }[];
  };
  return res.points.map((p) => ({ time: p.date, value: p.close }));
}
function toPt(rows: Row[]): Pt[] {
  return rows.map((r) => ({ time: r.date, value: r.value }));
}

// 截止日 = 服务端那份的最后一天;前端输入先截到这天再算(状态机末段对最后几天敏感,同一份数据才可比)
const cutoff = ref('rpRotate').at(-1)?.date ?? '';
function upTo(p: Pt[]) {
  return p.filter((x) => x.time <= cutoff);
}
const [qqq, xlp] = (await Promise.all([yahoo('QQQ'), yahoo('XLP')])).map(upTo);
const vix = upTo(toPt(ref('vix')));
const hy = upTo(toPt(ref('hyOas')));
if (qqq.at(-1)?.time !== cutoff) throw new Error(`前端 QQQ 不到 ${cutoff}(服务端缓存 1h),等缓存过期或重启服务再跑`);

const def = INDICATORS.rotationPhase;
const inputs = inputsOf('rotationPhase');
const out = def.compute(qqq, inputs, { daily: true, autoYear: false, series: { def: xlp, vix, hy } });
function at(key: string) {
  return out[def.plots(inputs).findIndex((p) => p.key === key)];
}
function lit(s: Pt[], k: number) {
  return new Set(s.filter((p) => p.value === k).map((p) => p.time));
}

const failures: string[] = [];
function sameSet(name: string, mine: Set<string>, theirs: Set<string>) {
  const bad = [...new Set([...mine, ...theirs])].filter((d) => mine.has(d) !== theirs.has(d)).sort();
  if (bad.length)
    failures.push(`${name}: 前端 ${mine.size} / 服务端 ${theirs.size},不一致 ${bad.length} 天,首个 ${bad[0]}`);
  else console.log(`${name}: ${theirs.size} 天逐日相同`);
}
function on(key: string) {
  return new Set(
    ref(key)
      .filter((r) => r.value === 1)
      .map((r) => r.date),
  );
}

sameSet('当时:高切低', lit(at('now'), 0), on('rpNowRotate'));
sameSet('当时:通杀', lit(at('now'), 1), on('rpNowKill'));
sameSet('当时:见底', lit(at('now'), 2), on('rpNowBottom'));
sameSet('最终:高切低', lit(at('finalRotate'), 0), on('rpRotate'));
sameSet('最终:通杀', lit(at('finalKill'), 0), on('rpKill'));
sameSet('买点确认', new Set(at('action').map((p) => p.time)), new Set(ref('rpAction').map((r) => r.date)));
sameSet('A 候选', new Set(at('candidate').map((p) => p.time)), new Set(ref('rpLowACandidate').map((r) => r.date)));
// 分型比 (日期, 值):值决定磨底 / V 形 / 续段的文字(两轮共用 ① 时同一天可能有两个,两边都照留)
const serverLabel = ref('rpLabel');
function labelKey(t: string, v: number) {
  return `${t}=${v}`;
}
sameSet(
  '分型',
  new Set(at('label').map((p) => labelKey(p.time, p.value))),
  new Set(serverLabel.map((r) => labelKey(r.date, r.value))),
);
if (!lit(at('finalRotate'), 0).size) failures.push('最终:高切低一天都没亮,数据不对');

console.log(failures.length ? `\n不一致(截止 ${cutoff}):\n${failures.join('\n')}` : `\n全部一致(截止 ${cutoff})`);
process.exit(failures.length ? 1 : 0);
