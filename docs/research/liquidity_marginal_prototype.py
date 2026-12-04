"""流动性三维边际色带原型：Q / G / P 各自判 紧(-1) / 平(0) / 松(+1)，按周（周三）输出。
规格见 docs/liquidity-marginal-panel-handoff.md。2026-12-04 在 semantic-garden 会话里做的一次性验证，不是生产代码。

用法：python3 -I liquidity_marginal_prototype.py <数据目录>
数据目录需要：
  - FRED 公开 CSV（免 key）：WRBWFRBL WALCL WDTGAL RRPONTSYD RPONTTLD SOFR IORB IOER 各一个 <ID>.csv
    curl -sL "https://fred.stlouisfed.org/graph/fredgraph.csv?id=<ID>&cosd=2018-01-01" -o <ID>.csv
  - ust.json：curl -s "localhost:3000/api/yield-curve?source=treasury" -o ust.json（财政部 par yield，免 key；取 1Y / 10Y）
"""
import csv, json, sys, bisect, statistics
from datetime import date, timedelta

D = sys.argv[1]

def load(sid):
    rows = list(csv.reader(open(f'{D}/{sid}.csv')))[1:]
    return {d: float(v) for d, v in rows if v not in ('', '.')}

res, walcl, tga = load('WRBWFRBL'), load('WALCL'), load('WDTGAL')
rrp, repo, sofr = load('RRPONTSYD'), load('RPONTTLD'), load('SOFR')
iorb = {**load('IOER'), **load('IORB')}
_ust = json.load(open(f'{D}/ust.json'))['series']
y1 = {p['date']: p['value'] for p in _ust['1Y']}
y10 = {p['date']: p['value'] for p in _ust['10Y']}

def asof(m, d):
    ks = sorted(m)
    i = bisect.bisect_right(ks, d) - 1
    return m[ks[i]] if i >= 0 else None

# ---- 特殊日：月末最后 2 个营业日、月初第 1 个营业日、15 号起的头 2 个营业日（含顺延）
# 营业日 = 工作日，去掉已过去日子里 SOFR 缺值的（节假日）。未结束的月份按工作日推月末，
# 不能拿「文件里该月最后两天」当月末——那样当月数据每多一天，历史结果就会变。
# ponytail: 未来节假日按工作日处理，月末恰逢节假日时偏一天；要精确就接联储假日表。
bset = set(sofr)
last_obs = max(bset)
def month_bdays(y, m):
    d, out = date(y, m, 1), []
    while d.month == m:
        ds = d.isoformat()
        if d.weekday() < 5 and (ds in bset or ds > last_obs):
            out.append(ds)
        d += timedelta(days=1)
    return out
special = set()
for y in range(2018, int(last_obs[:4]) + 1):
    for m in range(1, 13):
        ds = month_bdays(y, m)
        if not ds: continue
        special.update(ds[-2:]); special.add(ds[0])
        special.update([d for d in ds if int(d[8:]) >= 15][:2])

def pctl(hist, x):
    return 100 * sum(h < x for h in hist) / len(hist) if hist else None

# ---- Q：准备金 13 周变化在过去 3 年 13 周变化里的分位；RRP≈0 且准备金仍在降也算紧
weeks = sorted(res)
q = {}
for i, w in enumerate(weeks):
    if i < 13: continue
    d13 = res[w] - res[weeks[i - 13]]
    hist = [res[weeks[j]] - res[weeks[j - 13]] for j in range(max(13, i - 156), i)]
    if len(hist) < 156: continue
    p = pctl(hist, d13)
    r = asof(rrp, w)
    st = -1 if p <= 30 else (1 if p >= 70 else 0)
    # 谁在动：13 周里 联储资产 / TGA / RRP 对准备金的贡献（百万美元），取最负那项
    contrib = {'联储资产': walcl[w] - walcl[weeks[i - 13]],
               'TGA': -(tga[w] - tga[weeks[i - 13]]),
               'RRP': -((asof(rrp, w) or 0) - (asof(rrp, weeks[i - 13]) or 0)) * 1e3}
    q[w] = (st, round(p), round(d13 / 1e3), min(contrib, key=contrib.get))

# ---- G：近 10 个营业日里非特殊日有用量（≥1B）的天数；SOFR−IORB 相对自身 250 日中位数的偏离
spread = {d: round((sofr[d] - iorb[d]) * 100, 4) for d in sorted(sofr) if d in iorb}
sd = sorted(spread)
def g_at(w):
    i = bisect.bisect_right(sd, w) - 1
    if i < 250: return None
    last10 = sd[i - 9:i + 1]
    n_use = sum(1 for d in last10 if d not in special and repo.get(d, 0) >= 1)
    med = statistics.median(spread[x] for x in sd[i - 250:i])
    dev = round(sum(spread[x] for x in last10 if x not in special) / max(1, sum(x not in special for x in last10)) - med, 4)
    st = -1 if (n_use >= 4 or dev > 5) else (1 if (n_use == 0 and dev < 0) else 0)
    n_ord = sum(x not in special for x in last10)
    return (st, n_use, round(dev, 1), n_ord)

# ---- P：付鹏口径 = 1Y 是否抬升（短端定趋势）+ 10Y−1Y 方向（长端定节奏，只作风味标签）
# 1Y 20 个营业日变化 ≥ +12.5bp（半次加息）= 紧，≤ −12.5bp = 松；
# 另：1Y 没在降（Δ ≥ 0）而 10Y−1Y 收窄 ≥ 15bp = 紧（熊平早期，1Y 还没走够半次加息时先亮）；风味：10Y−1Y 收窄 = 平、走阔 = 陡
yd = sorted(d for d in y1 if d in y10)
def p_at(w):
    i = bisect.bisect_right(yd, w) - 1
    if i < 20: return None
    a, b = yd[i - 20], yd[i]
    chg = (y1[b] - y1[a]) * 100
    dsp = ((y10[b] - y1[b]) - (y10[a] - y1[a])) * 100
    st = -1 if (chg >= 12.5 or (chg >= 0 and dsp <= -15)) else (1 if chg <= -12.5 else 0)
    flavor = {-1: '熊', 1: '牛', 0: ''}[st] + ('平' if dsp <= 0 else '陡') if st else ''
    return (st, round(chg), round(dsp), flavor)

SYM = {-1: '█', 0: '·', 1: '░', None: ' '}
rows = []
for w in weeks:
    if w < '2021-08-01': continue
    rows.append((w, q.get(w), g_at(w), p_at(w)))

# 确认：新状态须连续 CONFIRM 周相同才生效，否则沿用上一生效状态
CONFIRM = 2
def confirm(states):
    out, cur, cand, n = [], None, None, 0
    for s in states:
        if s == cand: n += 1
        else: cand, n = s, 1
        if cur is None or n >= CONFIRM: cur = cand
        out.append(cur)
    return out
pc = confirm([r[3][0] if r[3] else None for r in rows])
rows = [(w, qq, gg, (pc[i], pp[0]) + tuple(pp[1:]) if pp else None) for i, (w, qq, gg, pp) in enumerate(rows)]

# 色带：每周一个字符，按月分隔
print('图例：█ 紧（Q 里 ▓ = 紧但主因是 TGA）  · 平  ░ 松（每字符 = 1 周）')
for name, idx in (('Q', 1), ('G', 2), ('P', 3)):
    line, cur = '', None
    for r in rows:
        if r[0][:7] != cur:
            cur = r[0][:7]; line += '|' if cur[5:] == '01' else ''
        line += ('▓' if idx == 1 and r[idx] and r[idx][0] == -1 and r[idx][3] == 'TGA' else SYM[r[idx][0] if r[idx] else None])
    print(f'{name} {line}')
print('  年份分隔 | = 1 月；起点 2021-08')

print('\n2025-06 起逐周明细：')
print('周三        Q(分位 Δ13w十亿 主因)        G(用量天/普通日 偏离bp)  P(生效 | 本周原始 Δ1Y Δ10Y−1Y 风味)')
for w, qq, gg, pp in rows:
    if w >= '2025-06-01':
        print(w, f'{SYM[qq[0]]} {qq[1]:>3} {qq[2]:>5} {qq[3]:<5}' if qq else '-' * 20,
              '  ', f'{SYM[gg[0]]} {gg[1]:>2}/{gg[3]} {gg[2]:>6}' if gg else '-', '  ', f'{SYM[pp[0]]} | {SYM[pp[1]]} {pp[2]:>4} {pp[3]:>4} {pp[4]}' if pp else '-')
