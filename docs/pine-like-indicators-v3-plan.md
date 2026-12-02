# 类 Pine 指标第三版 —— 轮动阶段改成指标

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 「特色指标 › 攻防」上格的轮动阶段标注(现在是服务端 8 条 `rp*` 序列拼成 8 个图层)改成一个指标图层:图例一行、阈值可调、「在编辑器中打开」后能改参数,读数与现在逐日相同。

**Architecture:** 同第一版攻防的做法 —— 算法原样复用(`rotationSeries`),指标定义只做包装:QQQ 是源线,XLP / VIX / HY 利差是序列参数,`timeframe: 'D'`。阈值从模块常量 `P` 改成参数穿进去。指标框架补一种 plot:**箭头标记**(`kind: 'markers'`,同现有 `render.markers`),展开成标记子线、周 / 月线按期取最大(同现有标记图层)。

**Tech Stack:** Bun + TypeScript、React、lightweight-charts 5.2、`bun test`、Biome。

前情:[`docs/pine-like-indicators.md`](pine-like-indicators.md)(§5、§7)、第一 / 二版方案、算法规格 [`docs/rotation-phase-handoff.md`](rotation-phase-handoff.md)。

## Global Constraints

- 改完跑 `bun run check`,必须全过(lint 带 `--error-on-warnings`)。**不要 git commit**,等用户发话。
- 注释中文、只写「为什么」;声明式优先;新函数插在相邻函数 JSDoc **之前**。
- 指标放 `src/shared/indicators/`,这里不许 import `web/`(AGENTS.md「约定」)。
- **算法逻辑不改**:缺省参数下 `rotationSeries` 的输出与改动前逐点相同(Task 1 有基准对账)。
- 服务端 8 条 `rp*` 序列、`/api/regime` 输出**保留不动**(同攻防,等设计文档 §5 第 1 项)。
- **和服务端逐日对账要回家跑**:公司库没有 `hyOas`(HY 利差),服务端 `rp*` 在这台电脑上是 unavailable(2026-12-02 实测)。公司这边靠单测(指标 = `rotationSeries` 包装,逐点相同)+ 浏览器看「缺 HY 时不画、提示缺数」。
- 性能:全历史 6976 天跑一次 `rotationSeries` 约 66ms(2026-12-02 实测),前端按输入缓存,可接受。

## 已定的取舍

1. **算法不重写、只包装**:指标 `compute` 直接调 `rotationSeries`,把 8 条 0/1 / 标记序列换成指标的 plot(同攻防第一版)。
2. **HY 缺了整个不画**:没有 HY 利差就判不出「信用危机型不算」,会把 2008 这类误画进来 —— 同服务端「输入缺了整组 unavailable」。取数层照常报「暂不可用:HY 利差」。
3. **开放 11 个阈值**(规则说明里写给人看的那些):高切低 4 个(QQQ 距高点、XLP 距 60 日高点、XLP 60 日涨幅、XLP/QQQ 60 日涨幅)、通杀 2 个(XLP 回撤、VIX)、恐慌 VIX、见底 2 个(QQQ 反弹、VIX)、HY 上限、第一阶段最少天数。周线背离的 RSI 周期 / 超卖线 / 差值、冷却天数等内部参数不开(调了也说不清含义)。
4. **新增 plot 种类 `markers`**(同 Pine `plotshape`):字段 `shape: 'up' | 'down'`、`text?: Record<string, string>`(值 → 文字,同现有 `render.markers.text`)。展开成 `render: { kind: 'markers', shape, text }` 的标记子线,渲染复用现有标记图层那套(挂在这格第一条非标记线上)。
5. **周 / 月线**:箭头按期取最大(「这一期里出现过就标上」,同现有标记图层);背景照旧只在日线画。
6. **图例**:箭头和背景都没有读数,在指标行里各给一个可点的名字切显隐(第二版背景类的小标签扩到箭头)。
8. **最终阶段背景拆成两样**(`finalRotate` / `finalKill`,各自一类):Codex 复现过,一轮走完后 QQQ 没突破旧高又进高切低时,两轮共用同一个 ① 极值日,前一轮的通杀和后一轮的高切低会在同一段日子同时亮(合成数据 41 天)。合成一样会丢掉其中一类;现在服务端也是两条独立背景叠着画,拆开才逐日一致。「当时」三类来自逐日单一状态,互斥,仍合成一样。
7. **重绘声明**:最终阶段背景、分型标签(标在 ① 极值日,事后才知道)、A 候选(还会挪)标 `repaints`;当时状态细带、买点确认箭头按设计是「当天收盘可知」,不标 —— 由新加的无前视测试验证,测不过就标 `repaints` 并在方案里记一笔,不改算法。

## 文件地图

| 文件 | 动什么 |
|---|---|
| `src/shared/calc/rotationPhase.ts`(+test)→ `src/shared/indicators/rotationPhase.ts`(+test) | `git mv`;阈值 `P` 改成参数(`ROTATION_DEFAULTS` + 各函数收 `p`);文件末尾加指标定义 `ROTATION_PHASE` |
| `src/shared/indicators/types.ts` | `PlotSpec.kind` 加 `'markers'`;加 `shape` / `text` |
| `src/shared/indicators/index.ts`(+test) | `IndicatorId` 加 `'rotationPhase'`、表里加一项(不进菜单);无前视测试给轮动阶段喂合成数据 |
| `src/web/views/chartDoc/layerPoints.ts`(+test) | 展开 markers 子线;周 / 月线 markers 按期取最大 |
| `src/web/views/chartDoc/Legend.tsx` | 指标行:markers 不出读数,和背景一样给可点名字 |
| `src/web/pages/featured/attackDefense.ts` | 上格 8 个 `rp*` 图层换成 1 个指标图层;删 `tri` / `band` / `ROTATION` / `STRIP` |
| `src/server/routes/regime.ts`、`docs/rotation-phase-handoff.md` | import 路径 / 文中路径跟着改 |
| `docs/pine-like-indicators.md`、`ROADMAP.md` | 完成后记进度 |

---

### Task 1: 算法搬进 `shared/indicators`,阈值改成参数

**Files:**
- Move: `src/shared/calc/rotationPhase.ts` → `src/shared/indicators/rotationPhase.ts`;`rotationPhase.test.ts` 同
- Modify: `src/server/routes/regime.ts`、`src/web/pages/featured/attackDefense.ts`(`ROTATION_LABELS` 的 import)、`docs/rotation-phase-handoff.md`、`src/shared/regimeSeries.ts`(注释路径)

**Interfaces:**
- Produces:
  - `export const ROTATION_DEFAULTS = { …原 P… }`、`export type RotationParams = typeof ROTATION_DEFAULTS`
  - `rotationSeries(qqq, xlp, vix, hyOas, p: RotationParams = ROTATION_DEFAULTS)`;`rotationEpisodes` 同
  - 内部用到阈值的函数(`weeklyDivergences`、`lowPointsA`、`clusterEnd`、`marks`、`runRotation` 等,以实际引用 `P.` 的为准)都多收一个 `p: RotationParams`

- [ ] **Step 0: 改前存基准**

scratchpad 建 `rp-baseline.ts`:`save` 模式拉 `/api/yahoo/history` 的 QQQ / XLP + `/api/regime` 的 `vix`,加常数 4 的假 HY,**连同四条输入一起**存盘,再存 `rotationSeries` 的输出(另加 `rotationPhase.test.ts` 那组合成数据的输出);`check` 模式**只用存下的输入**重算比对(不重新请求:跨收盘、缓存刷新会改输入,差异就分不清是谁造成的)。**改代码前** `save` 一次。

- [ ] **Step 1: `git mv` 两个文件,改所有 import / 注释路径**

`grep -rn "calc/rotationPhase" src docs AGENTS.md` 逐个改成 `shared/indicators/rotationPhase`(相对路径按文件位置算)。

- [ ] **Step 2: 写失败测试(参数生效)**

`rotationPhase.test.ts` 末尾加:

```ts
describe('阈值是参数', () => {
  it('缺省参数 = ROTATION_DEFAULTS,结果不变', () => {
    expect(rotationSeries(qqq, xlp, vix, hy(4), ROTATION_DEFAULTS)).toEqual(rotationSeries(qqq, xlp, vix, hy(4)));
  });
  it('恐慌线调到 VIX ≥ 40:合成数据最高 35,没有 A 点、没有确认箭头', () => {
    const r = rotationSeries(qqq, xlp, vix, hy(4), { ...ROTATION_DEFAULTS, botV: 40 });
    expect(r.rpAction).toEqual([]);
    expect(rotationSeries(qqq, xlp, vix, hy(4)).rpAction.length).toBeGreaterThan(0);
  });
  it('HY 上限调到 3:常数 4 的 HY 让这一轮变成信用危机型,背景不画', () => {
    const r = rotationSeries(qqq, xlp, vix, hy(4), { ...ROTATION_DEFAULTS, hyMax: 3 });
    expect(r.rpRotate.every((p) => p.value === 0)).toBe(true);
  });
});
```

(import 补 `ROTATION_DEFAULTS`。第二条若合成数据的确认箭头本来就是 0 个,改用 `rpLowACandidate` / `lowsA` 等能证明「VIX 阈值生效」的输出;前提断言保留,别写成恒真。)

- [ ] **Step 3: 实现** —— `const P = {…}` 改名 `export const ROTATION_DEFAULTS`(注释原样保留),加 `export type RotationParams = typeof ROTATION_DEFAULTS;`;把每个读 `P.xxx` 的函数加参数 `p: RotationParams` 并改成 `p.xxx`,调用处把 `p` 往下传;两个导出函数加末位参数 `p: RotationParams = ROTATION_DEFAULTS`。

- [ ] **Step 4: 验证** —— `bun test src/shared/indicators/rotationPhase.test.ts` 全过;`bun <scratchpad>/rp-baseline.ts "$PWD" check` 两份逐点相同;`bun run check` 全过。

---

### Task 2: 指标定义 + `markers` plot + 展开 / 周线 / 图例

**Files:**
- Modify: `src/shared/indicators/types.ts`、`src/shared/indicators/rotationPhase.ts`、`src/shared/indicators/index.ts`(+`index.test.ts`)
- Modify: `src/web/views/chartDoc/layerPoints.ts`(+test)、`src/web/views/chartDoc/Legend.tsx`

**Interfaces:**
- Consumes: Task 1 的 `rotationSeries(…, p)`、`ROTATION_DEFAULTS`、`ROTATION_LABELS`
- Produces: `IndicatorId` 含 `'rotationPhase'`;`INDICATORS.rotationPhase`;`PlotSpec.kind` 含 `'markers'`,`PlotSpec.shape?: 'up' | 'down'`、`PlotSpec.text?: Record<string, string>`

- [ ] **Step 1: 写失败测试**

`index.test.ts`:

```ts
describe('轮动阶段', () => {
  // 合成数据同 rotationPhase.test.ts(一轮完整的 高切低 → 通杀 → 见底);time 字段按指标的 LinePoint
  test('与 rotationSeries 逐点相同:背景按类拆、箭头值原样', () => {
    const ref = rotationSeries(qqqD, xlpD, vixD, hyD);
    const out = INDICATORS.rotationPhase.compute(qqqL, inputsOf('rotationPhase'), {
      daily: true,
      autoYear: false,
      series: { def: xlpL, vix: vixL, hy: hyL },
    });
    const keys = INDICATORS.rotationPhase.plots(inputsOf('rotationPhase')).map((p) => p.key);
    const at = (k: string) => out[keys.indexOf(k)];
    const lit = (s: LinePoint[], k: number) => s.filter((p) => p.value === k).map((p) => p.time);
    const on = (rows: { date: string; value: number }[]) => rows.filter((r) => r.value === 1).map((r) => r.date);
    expect(lit(at('finalRotate'), 0)).toEqual(on(ref.rpRotate));
    expect(lit(at('finalKill'), 0)).toEqual(on(ref.rpKill));
    expect(lit(at('now'), 0)).toEqual(on(ref.rpNowRotate));
    expect(lit(at('now'), 1)).toEqual(on(ref.rpNowKill));
    expect(lit(at('now'), 2)).toEqual(on(ref.rpNowBottom));
    expect(at('label').map((p) => [p.time, p.value])).toEqual(ref.rpLabel.map((r) => [r.date, r.value]));
    expect(at('action').map((p) => p.time)).toEqual(ref.rpAction.map((r) => r.date));
    expect(at('candidate').map((p) => p.time)).toEqual(ref.rpLowACandidate.map((r) => r.date));
    // 合成数据要真走出过一轮,否则上面全是空数组
    expect(lit(at('finalKill'), 0).length).toBeGreaterThan(0);
  });

  test('相邻两轮共用 ① 时最终阶段两样会同一天都亮:两样分开输出,都保留', () => {
    // 合成第二轮:第一轮走完后 QQQ 没回到旧高又跌,再次进入高切低(数据照 Codex 复现时的构造;具体节点实现时按能复现为准)
    // 断言:ref.rpRotate 与 ref.rpKill 有同一天都为 1 的日子(前提,别恒真),且指标两样在这些日子都亮
  });

  test('缺 HY(或 XLP / VIX)整个不画:判不出信用危机型,画了会把它误画进来', () => {
    const out = INDICATORS.rotationPhase.compute(qqqL, inputsOf('rotationPhase'), {
      daily: true,
      autoYear: false,
      series: { def: xlpL, vix: vixL, hy: [] },
    });
    expect(out.every((s) => s.length === 0)).toBe(true);
  });
});
```

数据准备:把 `rotationPhase.test.ts` 的 `day` / `path` 与 `qqq` / `xlp` / `vix` 节点复制过来(测试文件间不互相 import),`qqqD` 等是 `{ date, value }`,`qqqL` 等用 `.map((p) => ({ time: p.date, value: p.value }))` 转。

通用的 `无前视` describe 主源是正弦 `pts`,轮动阶段在上面一个点都不亮,等于空跑 → 通用用例里**跳过 rotationPhase**,另写专门的用例:主源换成 `qqqL`,四条腿按同一截止日截断,截点挑在状态切换、确认日前后(各取几个);断言全段的 `now` 三类都亮过、`action` 有点(前提),再逐个截点比 `now` / `action` 截到那天的部分与全段相同。另加一组磨底型(第一阶段 VIX 到过 30、要周线背离确认)的数据覆盖确认日。测不过就给对应 plot 标 `repaints`,在「已定的取舍」第 7 条补记原因。

`layerPoints.test.ts` 加:

```ts
describe('轮动阶段(箭头标记子线)', () => {
  const rp = pane([{ series: 'qqq', indicator: { id: 'rotationPhase' } }]);
  const doc: ChartDoc = { v: 1, panes: [rp] };
  test('展开:箭头子线是 markers 画法(形状 / 文字跟着),背景照旧拆类', () => {
    const view = expandIndicators(doc).panes[0].layers;
    const label = view.find((x) => x.id === 'l1#label');
    expect(label?.render).toMatchObject({ kind: 'markers', shape: 'down' });
    expect(view.find((x) => x.id === 'l1#action')?.render).toMatchObject({ kind: 'markers', shape: 'up', text: { '1': '确认' } });
    expect(view.filter((x) => x.id.startsWith('l1#now:')).map((x) => x.render?.kind)).toEqual(['background', 'background', 'background']);
  });
  test('请求:源线 + XLP / VIX / HY 三条序列参数,都取日线', () => {
    expect(layerRequests(rp.layers[0]).map((r) => [r.series, r.daily])).toEqual([
      ['qqq', true],
      ['XLP', true],
      ['vix', true],
      ['hyOas', true],
    ]);
  });
});
```

周 / 月线的取法抽成纯函数 `plotDisplay(p, pts, interval, tfDaily)`(layerPoints 内导出),直接测:同一周先有值 4、后有值 1 的 markers 点,'1W' 下保留 4(取最大;取最后一个会得 1,测得出);'1M' 同理;'1D' 原样返回同一个数组。线类 plot 走 `periodLast`、背景类走既有逻辑。

- [ ] **Step 2: 跑测试确认失败**(`rotationPhase` 不在 `INDICATORS`)

- [ ] **Step 3: `types.ts`**

```ts
  /** volume = 成交量柱 …;background = 背景色带 …;markers = 箭头标记(同 Pine plotshape):点值经 text 查成文字,周 / 月线按期取最大 */
  kind: 'line' | 'signed' | 'volume' | 'background' | 'markers';
  /** markers:箭头朝向(up 画在 K 线下方、down 画在上方,同现有 render.markers) */
  shape?: 'up' | 'down';
  /** markers:值 → 文字(同 render.markers.text) */
  text?: Record<string, string>;
```

- [ ] **Step 4: `rotationPhase.ts` 末尾加定义**

```ts
// 配色照原固定面板:黄 = 高切低、红 = 通杀、绿 = 见底;细带近实色、背景淡色(两层分开看,不叠色)
const NOW_STRIP = 0.9;
const FINAL_BG = 0.15;
const ROTATE = '#f59e0b';
const KILL = '#ef4444';
const BOTTOM = '#16a34a';

// 源线 = QQQ(进攻腿);XLP / VIX / HY 利差是序列参数。固定日线算:状态机按交易日走,周 K 上重算没有意义
export const ROTATION_PHASE: CloseDef = {
  label: '轮动阶段',
  title: () => '轮动阶段',
  place: 'overlay',
  timeframe: 'D',
  inputs: {
    def: { kind: 'series', title: '防守腿', default: 'XLP' },
    vix: { kind: 'series', title: 'VIX', default: 'vix' },
    hy: { kind: 'series', title: 'HY 利差', default: 'hyOas' },
    rotQ: { kind: 'number', title: '高切低·QQQ 距 250 日高', default: ROTATION_DEFAULTS.rotQ, min: -0.5, max: 0 },
    rotX: { kind: 'number', title: '高切低·XLP 距 60 日高', default: ROTATION_DEFAULTS.rotX, min: -0.3, max: 0 },
    rotXUp: { kind: 'number', title: '高切低·XLP 60 日涨', default: ROTATION_DEFAULTS.rotXUp, min: 0, max: 0.5 },
    rotRel: { kind: 'number', title: '高切低·XLP/QQQ 60 日涨', default: ROTATION_DEFAULTS.rotRel, min: 0, max: 1 },
    killX: { kind: 'number', title: '通杀·XLP 回撤', default: ROTATION_DEFAULTS.killX, min: -0.5, max: 0 },
    killV: { kind: 'number', title: '通杀·VIX ≥', default: ROTATION_DEFAULTS.killV, min: 10, max: 80 },
    botV: { kind: 'number', title: '恐慌·VIX ≥', default: ROTATION_DEFAULTS.botV, min: 10, max: 80 },
    endUp: { kind: 'number', title: '见底·QQQ 反弹', default: ROTATION_DEFAULTS.endUp, min: 0.01, max: 1 },
    endV: { kind: 'number', title: '见底·VIX <', default: ROTATION_DEFAULTS.endV, min: 10, max: 80 },
    hyMax: { kind: 'number', title: '信用危机·HY ≥', default: ROTATION_DEFAULTS.hyMax, min: 1, max: 30 },
    minP1: { kind: 'number', title: '第一阶段最少天数', default: ROTATION_DEFAULTS.minP1, min: 1, max: 250, int: true },
  },
  // 同格里排前面的画在上层:箭头在最上,细带压在背景上面(否则半透明背景盖上去混色)
  plots: () => [
    // 分型标在 ① 极值日,事后才知道
    { key: 'label', title: '分型', color: '#737373', kind: 'markers', shape: 'down', text: ROTATION_LABELS, repaints: true },
    { key: 'action', title: '买点确认', color: '#0284c7', kind: 'markers', shape: 'up', text: { '1': '确认' } },
    // 这一波恐慌还没结束,QQQ 再创新低它就挪过去
    { key: 'candidate', title: 'A 候选', color: '#86efac', kind: 'markers', shape: 'up', text: { '1': 'A 候选' }, repaints: true },
    {
      key: 'now',
      title: '当时',
      color: ROTATE,
      kind: 'background',
      strip: true,
      classes: [
        { title: '当时:高切低', color: ROTATE, opacity: NOW_STRIP },
        { title: '当时:通杀', color: KILL, opacity: NOW_STRIP },
        { title: '当时:见底', color: BOTTOM, opacity: NOW_STRIP },
      ],
    },
    // 最终阶段事后倒推到极值日;两样分开:相邻两轮共用 ① 时,前一轮通杀和后一轮高切低会同一天都亮(见已定的取舍第 8 条)
    {
      key: 'finalRotate',
      title: '最终:高切低',
      color: ROTATE,
      kind: 'background',
      repaints: true,
      classes: [{ title: '最终:高切低', color: ROTATE, opacity: FINAL_BG }],
    },
    {
      key: 'finalKill',
      title: '最终:通杀',
      color: KILL,
      kind: 'background',
      repaints: true,
      classes: [{ title: '最终:通杀', color: KILL, opacity: FINAL_BG }],
    },
  ],
  compute: (pts, i, { series }) => {
    const dated = (p: LinePoint[]) => p.map((x) => ({ date: x.time, value: x.value }));
    const [def, vix, hy] = [series.def ?? [], series.vix ?? [], series.hy ?? []];
    // 缺腿不画(同服务端整组 unavailable):没有 HY 判不出信用危机型,画了会把 2008 这类误画进来
    if (!pts.length || !def.length || !vix.length || !hy.length) return [[], [], [], [], [], []];

    const p = { ...ROTATION_DEFAULTS, ...pickNumbers(i) };
    const r = rotationSeries(dated(pts), dated(def), dated(vix), dated(hy), p);
    const pts1 = (rows: { date: string; value: number }[]) => rows.map((x) => ({ time: x.date, value: x.value }));
    // 背景:一组互斥标志合成类别下标(当时状态逐日只有一个;最终阶段两样不互斥,各自单独成一组)
    const classOf = (flags: { date: string; value: number }[][]) =>
      flags[0].flatMap((x, d) => {
        const k = flags.findIndex((f) => f[d].value === 1);
        return k < 0 ? [] : [{ time: x.date, value: k }];
      });

    return [
      pts1(r.rpLabel),
      pts1(r.rpAction),
      pts1(r.rpLowACandidate),
      classOf([r.rpNowRotate, r.rpNowKill, r.rpNowBottom]),
      classOf([r.rpRotate]),
      classOf([r.rpKill]),
    ];
  },
};
```

`pickNumbers(i)`:从 inputs 取出 11 个数值阈值(`Object.fromEntries(Object.entries(i).filter(([k]) => k in ROTATION_DEFAULTS))`,类型收窄成 `Partial<RotationParams>`),写成文件内的小函数,放在定义之前。import 补 `CloseDef` / `LinePoint` from `./types`。

`index.ts`:`IndicatorId` 加 `'rotationPhase'`;`INDICATORS` 加 `rotationPhase: ROTATION_PHASE`;`INDICATOR_IDS` **不加**(同攻防:VIX / HY 是写死的语义,对任意线加没意义),注释补一句。

- [ ] **Step 5: `layerPoints.ts`**

`expandLayer` 线类分支里 render 那行换成:

```ts
            ...(p.kind === 'markers'
              ? { render: { kind: 'markers' as const, shape: p.shape ?? 'up', ...(p.text && { text: p.text }) } }
              : p.kind !== 'line' && { render: { kind: p.kind } }),
```

(`render.markers` 的字段以 `chartDoc.ts` 里 `Render` 类型为准;若不收 `shape` 缺省,保留 `?? 'up'`。)

`plotData` 里线类分支换成调新抽出来的纯函数(箭头按期取最大,同现有标记图层;其余照旧):

```ts
/** 指标一样(非背景)在当前周期下画的点:箭头按期取最大(同现有标记图层),固定日线的线按期取末值 */
export function plotDisplay(p: PlotSpec, pts: LinePoint[], interval: Interval, tfDaily: boolean): LinePoint[] {
  if (p.kind === 'markers') return periodMax(pts, interval);
  return tfDaily ? periodLast(pts, interval) : pts;
}
```

```ts
      return [[plotId(l, p), { display: plotDisplay(p, pts, interval, tfDaily) }] as const];
```

(`periodMax` 在 '1D' 下要返回原数组;若 `aggregateMax` 对 '1D' 不是原样返回,先判 `interval === '1D' ? pts : periodMax(...)`。)

`positiveScale` 的 `values` 里,除了类别子线,markers 子线也不算(它们挂隐形轴、值是标志):判断用 `plotSpecOf` 拿不到原格的子线,改为在 `values` 里按 `plotsOf(l, …)` 过滤 `kind === 'markers'` 的 key —— 若实现麻烦,确认 markers 值恒为正(1~4)、不挡对数轴即可,不改。

- [ ] **Step 5b: `useDocChart.ts` 箭头 effect 改读展开后的文档**(Codex 指出:现在遍历 `doc.panes`,原图层只有 `indicator`、没有 `render.markers`,指标的箭头子线一个都收不到)

注释「箭头标记:同一格的标记图层合起来…」那个 effect 里 `doc.panes.flatMap(...)` 换成 `view.panes.flatMap(...)`,依赖 `[doc, data]` 换成 `[view, data]`;宿主仍是这格第一条非标记图层(展开后上格是 QQQ 蜡烛)。注释补一句「读展开后的文档:指标的箭头 plot 展开成标记子线后才是标记图层」。浏览器验收时确认箭头真画出来(单测测不到)。

- [ ] **Step 6: `Legend.tsx` 的 `IndicatorRow`**

读数那段的过滤改成 `.filter((p) => !p.classes && p.kind !== 'markers' && !off.has(p.key))`;小标签那段改成 `.filter((p) => p.classes || p.kind === 'markers')`,`title` 文案「显示 / 隐藏 X 背景」改成「显示 / 隐藏 X」。

- [ ] **Step 7: 全量检查** —— `bun run check` 全过。

---

### Task 3: 面板改用指标 + 对账

**Files:**
- Modify: `src/web/pages/featured/attackDefense.ts`

- [ ] **Step 1: 上格换成指标图层**

`p1.layers` 里 `...ROTATION` 换成:

```ts
        // 一个指标出分型 / 确认 / A 候选箭头、当时细带、最终背景(定义见 shared/indicators/rotationPhase)。
        // 服务端那 8 条 rp* 序列仍照发(见 docs/pine-like-indicators.md §5),这里不再读
        { id: 'l5', series: 'qqq', scale: 'right', color: '#737373', title: '轮动阶段', indicator: { id: 'rotationPhase' } },
```

删掉 `tri`、`band`、`ROTATION`、`STRIP` 及其注释,和不再用的 `Layer` / `ROTATION_LABELS` import(desc 文案不动)。文件头注释改成「上格 = QQQ 蜡烛 + XLP + 轮动阶段指标;下格 = 攻防指标」。

- [ ] **Step 2: `bun run check`**(`views/regime/docs.test.ts` 校验这份 ChartDoc 往返)

- [ ] **Step 3: 浏览器实测(公司电脑,隔离上下文)**

1. 攻防页上格:因为没有 HY,不画任何标注,右上角提示「暂不可用」里有 HY 利差(或轮动阶段图层名);下格攻防照常。控制台无报错。
2. 编辑器(导入一份带假 HY 的图:源线 qqq + 指标,`inputs: { hy: 'vix', hyMax: 100 }` —— VIX 一直有数,把信用危机上限抬到 100 让它永远不触发,只为能画出来;`hyMax` 不抬的话 VIX ≥ 6 会把每一轮都判成信用危机型、什么都不画):箭头、细带、背景都出现;图例一行「轮动阶段」,点「分型」「当时」「最终」等小标签能单独显隐;切周线背景消失、箭头还在;数据页出 3 个序列参数 + 11 个阈值,把「恐慌·VIX ≥」调高,确认箭头变少。

- [x] **Step 4: 回家对账**(2026-12-02 家里跑,全部一致)

scratchpad 写 `rp-parity.ts`(同 `ad-parity.ts` 的写法):截止日 = 服务端 `rpRotate` 最后一天;前端输入 Yahoo QQQ / XLP + `/api/regime` 的 `vix` / `hyOas` 截到截止日;背景 5 条比亮的日子;`rpLabel` 比完整的 (日期, 值)(值决定磨底 / V 形 / 续段的文字);`rpAction` / `rpLowACandidate` 值恒为 1,比日期即可;有差异退出码非 0,并打印四条输入腿与服务端那份的差异(区分「缓存没同步」和「算法不一致」)。美股休市时跑。

---

### Task 4: 收尾

- [ ] `docs/pine-like-indicators.md` §7 加第三版状态行(对账回家跑的结果待补);`ROADMAP.md` L2-3 过渡方案那段补「轮动阶段 2026-12-xx 已改成指标图层,服务端 rp* 序列暂留」。
- [ ] `bun run check` → code-review-diff → 交给用户;不 commit。

## 自查

- ROADMAP L2-3「轮动阶段 `rp*` 10 条,同样拼法,届时一起改写」→ Task 2 / 3(实际 `RP_KEYS` 是 8 条)。
- 名字一致:`ROTATION_DEFAULTS` / `RotationParams` / `ROTATION_PHASE` / `rotationPhase`(IndicatorId)/ plot key `label` `action` `candidate` `now` `final` / 序列参数 `def` `vix` `hy`。
- Codex review(2026-12-02)7 条已并入:最终阶段两样不互斥(拆开,补多轮重叠测试)、箭头 effect 读原文档导致箭头全丢(改读 view)、无前视会空跑(专门用例 + 真四腿数据)、周线测试分不清取最大 / 取末值(抽 `plotDisplay` 直接测)、浏览器假 HY 会触发信用危机排除(抬 `hyMax`)、基准没冻结输入(连输入一起存)、回家对账要比分型的值。
- 已知不做:服务端 `rp*` 删除(§5 第 1 项)、编辑器菜单加轮动阶段、周线背离等内部参数开放。
