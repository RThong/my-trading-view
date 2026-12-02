# 类 Pine 指标 —— Pine 调研与借鉴设计

> 写于 2026-12-02。对应 ROADMAP「后话」里的 TS 指标模块(`defineIndicator`)与 L2-3 那条「攻防作第一个用例」。
> 本文回答三件事:Pine 是怎么设计的、对照现状哪些值得借、借过来长什么样。**设计未经确认;§5 的待定项第一版用不到,第一版做完再定。**
> Pine 资料来源:官方 v6 文档(下文 §6 列出页面),2026-12-02 读。个别长页后半段只读到摘要,标了「摘要」的地方没逐字核对。

---

## 1. Pine 的设计骨架

1. **输出先声明,值逐根算**。`plot` / `bgcolor` / `fill` / `plotshape` 等只能写在脚本顶层(不能放进 `if`),
   所以算之前就知道「有几样输出、各叫什么」。Style 设置页、图例(status line)、Data Window、报警下拉、CSV 导出全按这份清单自动生成。
2. **plot 是指标的公开输出**。一个 plot 同时供:画图、读数、报警条件(任何 `plot*()` 都能直接当报警触发条件)、CSV 导出、
   别的指标当输入(`input.source` 可选别的脚本的 plot)。`display.none` = 算但不画、不撑纵轴,照样能被引用。
   画线对象(`label.new` / `line.new` / `table`)这些用途一概没有,且每种默认最多 50 个、上限 500。
3. **按条件变化靠改值 / 改色,不靠增减 plot**。不画 = 值给 `na` 或颜色给 `na`;颜色可逐根变(`bgcolor(cond ? 绿 : 红)` 是一层,不用拆两层)。
   `plot.style_line` 遇 `na` 连过去,`plot.style_linebr` 遇 `na` 断开。
   颜色规则:逐根颜色只要是「在几个常量色之间选」,Style 页还给每个色出选择器;只要有一个颜色是运行时算出来的(含 `color.from_gradient`),所有选择器都没了。
4. **输入有 schema**。类型 int / float / bool / string / enum / color / symbol / timeframe / source / time / price;带 `minval` / `maxval` / `step`、
   `group`(分节)、`inline`(同行)、`tooltip`、`active`(由另一个 bool 输入控制是否可用)。参数值属于图上的这个指标实例,不在脚本里;改参数整段重算。
5. **重绘有分类,「不看未来」是默认**。
   - 官方四类:普遍可接受(盘中未收盘 K 线在变)/ 可能误导(**把信号画回过去**,如 pivot、ZigZag)/ 不可接受(泄露未来,如 `lookahead_on` 不带 `[1]`)/ 不可避免(数据商修订、历史起点变化)。
   - 跨周期取数唯一推荐写法:`request.security(sym, tf, expr[1], lookahead = barmerge.lookahead_on)` —— 只取已确认的高周期值。
   - 「画回过去」的建议:默认不画回去,给一个输入让用户自己打开。
   - 报警:推荐「K 线收盘时触发一次」;用户创建报警时,脚本、参数、品种、周期整份快照到服务器,之后改脚本不影响已建的报警。

其余要点:

- `indicator(timeframe = "D")` 可让整个指标固定在某周期上算,与图表周期无关(`timeframe_gaps` 控制非新值的 K 线给 `na` 还是沿用)。
- 层级(摘要,未逐字核对):背景 < 填色 < 线 < 水平线 < 画线对象 < 表格,同组按代码顺序;`explicit_plot_zorder = true` 改为严格按代码顺序;`behind_chart` 默认 `true`(叠加指标画在 K 线下面)。
- `fill()` 只能在两个 plot 或两个 hline 之间,不能混;颜色可逐根变。
- `hline` 价位和颜色都不能逐根变(要动态水平线用 `plot`)。
- 每个脚本 64 个 plot 计数,逐根变色的 plot 记 2;`hline` / 画线对象不计。
- library:`import 用户/库名/版本`,版本号必填、不自动升级(「自动升级可能悄悄改变脚本行为」)。

## 2. 对照现状

| Pine | 本项目 | 差距 |
|---|---|---|
| 顶层声明 plot | `indicatorDefs` 的 `plots(periods)` 与数据无关、先于数据定下 | 一样 |
| 一个指标图例一行 | 一样(`layerPoints` 展开成子线,图例按原图层分组) | — |
| `display.all - display.pane` | 图层 `hidden`:不画、图例照给读数 | 一样 |
| `hline` / `plotshape` | `refLines` / `render: markers`(带 `text` 映射) | 够用 |
| 跟随图表周期 | 同(周线按周 K 算) | 缺「固定日线算」的选项 |
| plot 是公开输出 | 指标输出只活在前端渲染里 | **缺**:攻防因此拆成服务端 8 条序列 + 8 个图层(过渡方案) |
| 输入 schema、多输入 | 只有 `periods` 数组、单输入 | **缺**:攻防要两条序列 + 三个小数参数 |
| 逐根颜色 | `background` 一层一个颜色;只有成交量的点带 color | **缺**:攻防 6 层背景、轮动 10 层 |
| 重绘声明 | 「末段待定」「最终 vs 当时」只写在 desc 里 | **缺**:代码不知道哪条输出会改写历史 |

## 3. 借什么

### 3.1 必借(攻防改写时一起做)

1. **指标输出可当序列引用**。指标计算挪进 `shared/`(纯函数,服务端也能跑;颜色留前端),
   默认参数下的输出登记成可引用 id(写法待定,见 §5),报警规则、`/api`、别的指标都能引用。
   做完删掉攻防的 8 条服务端序列与 `background` 的 `opacity` / `strip` 拼法。
2. **输入 schema,含「序列」类型**(= Pine 的 `input.source` / `input.symbol`)。多输入就靠它:
   默认值是注册表 id,用户可换。ChartDoc 只存改过的参数,`parseChartDoc` 按 schema 校验(越界 / 类型错 → 丢掉回默认);
   编辑器的指标设置面板按 schema 自动生成。
3. **每点带类别、颜色从调色板取**。背景 / 细带的 plot 每天输出一个类别(如 `defense`),定义里给每个类别配色;
   用户可改每个类别的颜色(对应 Pine「在常量色之间选色,选择器还在」)。攻防背景 6 层 → 2 个 plot。
4. **输出声明是否改写历史**(`repaints: true`)。
   - 报警只允许挂在不改写历史的输出上;
   - 一个通用测试覆盖所有指标:对每个 `repaints` 不为真的输出,「截到第 t 天算出的第 t 天值」= 「全段算出的第 t 天值」(抽若干 t)。
     把 AGENTS.md「无前视」约定机械化,不再逐个指标手写锁死测试。

### 3.2 按需借

1. **固定日线算**(`timeframe: 'D'`):日线上算,周 / 月线取每期最后一个值。ZigZag、轮动阶段这种在周 K 上重算会变样的用它;
   顺带解掉「背景色带只在日线画」。
2. **两条 plot 之间填色,逐点变色**(`fill`):ROADMAP §4.1 里「放到类 Pine 里做」的那项。有 3.1-3 之后顺手。
3. **指标版本号**:L4 开始存档指标输出时才要,同 `alertRules` 的 `version`。
4. **按 plot 种类自动定层级**(背景 < 填色 < 线 < 参考线 < 标记):作者不用手排「细带排在背景前面」。

### 3.3 不借

| 不借 | 理由 |
|---|---|
| 文本 DSL、const / input / simple / series 四级限定符 | TS 类型已经给出同样约束;指标由人(或 Claude)写 TS 进仓库 |
| 逐根执行、`var` / `varip`、回滚 | 为盘中 tick 设计;EOD 整数组一次算更简单,无前视靠 3.1-4 的测试保证 |
| 画线对象 `label.new` / `line.new` / `table` | 有数量上限、不进图例、不能报警;`markers` + 文字已够 |
| `request.security` 的 gaps / lookahead / 动态请求 | 对齐已有 `combineSeries` 与「按发布日对齐」约定;序列输入固定「只取已确认值」一种口径 |
| library 发布 / 导入 / 权限 | 单仓库自用,`import` 即可 |
| 在线脚本沙箱 | ROADMAP 已定不做 |

## 4. 草图

### 4.1 定义(`shared/`,纯计算)

> 第一版先留在 `web/chart/indicatorDefs.ts`(和 EMA 等同处、配色写在定义里),挪进 `shared/` 等 §5 第 1 / 2 项定了再做,见 §7。

```ts
defineIndicator({
  id: 'attackDefense',
  place: 'pane',
  timeframe: 'D',
  inputs: {
    def: { kind: 'series', default: 'XLP', title: '防守腿' },
    off: { kind: 'series', default: 'qqq', title: '进攻腿' },
    swing: { kind: 'float', default: 0.1, min: 0.05, max: 0.2, step: 0.01, title: '慢线反转' },
    ma: { kind: 'int', default: 20, min: 5, max: 60, title: '快线均线' },
    band: { kind: 'float', default: 0.03, min: 0.01, max: 0.1, step: 0.005, title: '快线带宽' },
  },
  plots: [
    { key: 'ratio', kind: 'line', title: '比值' },
    { key: 'ma', kind: 'line', title: '均线' },
    { key: 'slow', kind: 'background', title: '慢线', repaints: true,
      classes: ['defense', 'offense', 'defensePending', 'offensePending'] },
    { key: 'fast', kind: 'strip', title: '快线', classes: ['defense', 'offense'] },
  ],
  // 复用 shared/calc/attackDefense;返回每个 plot 的点,类别型 plot 的点值是类别名
  compute: ({ def, off }, p) => ({ ratio, ma, slow, fast }),
});
```

颜色(含类别配色)放前端一张表,按 `指标 id + plot key` 查;`shared/` 不碰颜色。

### 4.2 ChartDoc 里的实例

```ts
// 现有 Indicator = { id, periods? };加两个可选字段,v 仍为 1
type Indicator = {
  id: IndicatorId;
  periods?: number[];                       // EMA / RSI 照旧
  inputs?: Record<string, number | string | boolean>;  // 只存改过的
  styles?: Record<string, { color?: string; classes?: Record<string, string>; hidden?: true }>;
};
```

### 4.3 交付顺序与估时

1. 机制:`defineIndicator` + 输入 schema(含序列输入取数)+ 类别型 plot 渲染 + 通用无前视测试 —— 约 1 天
2. 攻防 tab 改用指标 —— 约半天(8 条服务端序列与 `background` 的 `opacity` / `strip` 等 §5 第 1 项定了再删,见 §5)
3. 编辑器设置面板按 schema 生成 —— 约 2 小时
4. 输出可引用(服务端算 + 登记 id)—— 约 2 小时;L4 报警要用时再做也行
5. 轮动阶段改写 —— 约半天

## 5. 待定(第一版做完再定)

第一版范围:`defineIndicator` 机制 + 攻防改写(§4.3 第 1~2 步),不做用户改色、不迁旧指标。
攻防 tab 改用新指标,**服务端那 8 条序列先留着**(`/api/regime` 照发):第 1 项定之前删了就没有替代的 API,
而仓库外可能有人在读(semantic-garden 的 skill 读 :3000、浏览器里自建 tab 可能引用这几个 id)。定了第 1 项、确认没人用再删。

1. 可引用 id 的写法(如 `ind:attackDefense.fast`),以及是否只给默认参数的输出登记(建议:只登默认参数;改了参数的实例只在图里算)。
2. 指标定义挪到 `shared/` 后,现有 EMA / 布林带 / MACD / RSI / 成交量要不要一起迁(建议:一起迁,同一套 `defineIndicator`,不留两套)。✅ 第二版(2026-12-02)已迁到参数 schema,仍在 `web/chart/indicatorDefs`;挪 `shared/` 待第 1 项定。
3. 类别配色的用户覆盖存在 ChartDoc 的 `styles` 里(建议),还是存 localStorage 偏好。
4. `timeframe` 缺省值:`'chart'`(现有指标行为)还是 `'D'`(建议缺省 `'chart'`,攻防 / 轮动显式写 `'D'`)。

第一版 review(2026-12-02,`/code-review` + Codex)留给第二版的三条(第二版迁旧指标时一起做):

5. **plot 的线宽 / 右轴价签**:指标子线一律 1px、不出右轴最新值标签(`useDocChart` 按 `isPlotLayer` 判),攻防的比值从 2px 带价签的主线变成了细线。给 `PlotSpec` 统一加 `linewidth` / 价签开关(同 Pine `plot(linewidth, display)`),别给攻防开特例。✅ 第二版已做(2026-12-02):`PlotSpec.linewidth` / `priceLabel`,只给攻防的比值和均线开。
6. **按 plot 显隐**:类别背景不进图例(`IndicatorRow` 滤掉 `classes`),现在只能整个指标一起藏,不能只藏背景留比值;导出图片的图例也少了背景各类的名字。做法参考 TV 指标「样式」里每个 plot 的勾选框。✅ 第二版已做(2026-12-02):`indicator.hiddenPlots`;编辑器数据页逐个勾,固定面板图例里背景类 plot(快线 / 慢线)可点;导出图片的图例仍不列背景类。
7. **`setIndicatorPeriods` 会丢 `inputs`**(`chartDoc.ts`,重建成 `{ id, periods }`):第一版没有同时带周期和参数的指标所以走不到;EMA / RSI 迁进 schema 时必须一起改。✅ 第二版已做(2026-12-02):`setIndicatorPeriods` 换成 `setIndicatorInput`,周期并进 `inputs`,改一个参数不丢别的参数和显隐。
8. **脚本化(页面里写指标、复制文本分享,同 TV 发布 Pine)暂不做**(2026-12-02 用户定):自用为主,发给别人看用导出图片 / JSON 就够;代价是页面脚本没有 typecheck / 单测 / lint 保护。真要做时路线已定:语法用 JS(不自造语言、不写解析器),函数库照 Pine 命名(`input.*` / `plot` / `bgcolor` / `ta.*` / `request`),在 Web Worker 里整列计算;`indicatorDefs` 现有定义只依赖参数 schema、`plots(inputs)` 和纯函数 `compute(pts, inputs, ctx)`,把函数体改成脚本文本即可迁过去。取数仍走注册表序列 id,所以对方也得跑这个看板。
9. **周 / 月线下同一期两个不同分型只留一个**(第三版 review 2026-12-02,`/code-review` + Codex 复验):箭头按期取最大(`plotDisplay` → `aggregateMax`),分型标签的值是类别码(1~4),同一期两个不同类别时只剩码大的那个、另一个连文字一起丢。旧固定面板(`rpLabel` 标记图层)也是这样,不是第三版引入的;合成数据与「真实价格 + 常数 HY」能碰出来,缺省参数 + 真实 HY 的历史里没见过。要修就按 (周期, 类别值) 去重,同期不同类别都留,确认 / 候选这类恒为 1 的仍每期一个。

## 6. 读过的 Pine 文档(v6)

- 语言:execution-model、script-structure、declaration-statements、type-system
- 取数 / 输入:concepts/other-timeframes-and-data、concepts/repainting、concepts/inputs、concepts/libraries
- 画法:visuals/overview、plots、fills、backgrounds、levels、text-and-shapes、colors、lines-and-boxes
- 报警 / 限制:concepts/alerts、writing/limitations、faq/visuals、faq/alerts

均在 `https://www.tradingview.com/pine-script-docs/` 下(旧的 `concepts/plots` 等已重定向到 `visuals/…`);函数参考手册页是前端渲染、抓不到。

## 7. 第一版实施方案

状态:✅ 第一版完成(2026-12-02)。攻防下格已是一个指标图层;与服务端 8 条序列对账(截止 2026-12-01,6976 天)8 条逐点相同。剩下的(删服务端 8 条序列、输出可引用、参数面板、旧指标迁移、轮动阶段)见 §5。

第二版:✅ 完成(2026-12-02),方案见 [`pine-like-indicators-v2-plan.md`](pine-like-indicators-v2-plan.md)。EMA / RSI / 布林带 / MACD 迁到参数 schema(周期并进 `inputs`,旧存档的 `indicator.periods` 载入时并进来),编辑器按 schema 出参数面板 + 按 plot 显隐,攻防比值 / 均线恢复 2px 带价签;缺省参数读数与第一版 16 组输入逐点相同。攻防仍不进「加指标」菜单(算法要求比值为正)。剩下的:删服务端 8 条序列与输出可引用(§5 第 1 项)、轮动阶段改写成指标。

目录整理(2026-12-02):指标从 `web/chart/indicatorDefs.ts` 挪到 `src/shared/indicators/`,一个指标一个文件(`ema` / `bb` / `macd` / `rsi` / `volume` / `attackDefense`,攻防的算法与定义合一),`index.ts` 汇总、`types.ts` 放类型、`ta.ts` 放基础函数(原 `web/chart/indicators.ts`)、`zigzag.ts` 原 `shared/calc/zigzag.ts`;涨跌色挪到 `shared/colors.ts`。逻辑未改:缺省读数 16 组、攻防 8 条对账逐点相同。

第三版:✅ 完成(2026-12-02),方案见 [`pine-like-indicators-v3-plan.md`](pine-like-indicators-v3-plan.md)。攻防上格的轮动阶段改成一个指标图层(`shared/indicators/rotationPhase`,算法原样包装 `rotationSeries`,11 个阈值成参数);指标框架加了箭头标记 plot(`kind: 'markers'`,同 Pine `plotshape`)。合成数据单测与 `rotationSeries` 逐点相同,「当时」细带与确认箭头过了无前视测试。与服务端 8 条 rp* 序列逐日对账(2026-12-02 家里跑,截止 2026-12-01)全部一致:当时三类 / 最终两类背景、确认、分型逐日相同(A 候选两边都是 0 天),对账脚本已删。服务端 8 条 rp* 序列暂留(同攻防,§5 第 1 项)。

逐步方案见 [`pine-like-indicators-v1-plan.md`](pine-like-indicators-v1-plan.md)。要点:

- 范围:参数 schema(含序列参数)+ 固定日线 + 类别型背景 plot + `repaints` 声明与通用无前视测试,攻防下格从 8 个图层换成 1 个指标图层;服务端 8 条序列保留。
- 类别型背景 plot 渲染时在内存里拆成几条 0/1 子线,复用现有 `background` 画法,渲染层不加新画法。
- 验收:对账脚本比服务端 8 条序列与新指标输出,逐日相同(最后一天除外);浏览器里切日 / 周线、显隐、在编辑器中打开各看一遍。
- 顺带发现:布林带按全段数据决定是否取对数,截到不同日子可能换口径,第一版标 `repaints`。
