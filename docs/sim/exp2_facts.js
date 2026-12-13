'use strict';
// 实验 3：逐条实测"物理事实清单" 1–6
const { Vine, hann, flicks, run, probe, peakIn, rms, maxAbsIn, f } = require('./vine');
const c = 1 / 0.6, T = 2 / c;
const A = 0.08, D = 0.18;

console.log('=== 事实1：波速与浪的大小/形状无关；同向两浪间距不变 ===');
for (const gamma of [0, 0.35]) {
  for (const [A1, D1] of [[0.01, 0.18], [0.08, 0.18], [0.30, 0.18], [0.08, 0.10], [0.08, 0.30], [0.30, 0.10]]) {
    const vn = new Vine({ gamma });
    const rec = probe(vn, flicks([{ t0: 0, D: D1, A: A1 }]), 0.9, [0.25, 0.75]);
    const p1 = peakIn(rec[0].t, rec[0].u, 0, 0.5), p2 = peakIn(rec[1].t, rec[1].u, D1 / 2 + 0.75 / c - 0.1, D1 / 2 + 0.75 / c + 0.1);
    console.log(`gamma=${gamma} A=${A1.toFixed(2)} D=${D1.toFixed(2)}  实测波速=${(0.5 / (p2.t - p1.t)).toFixed(4)} L/s (设定 ${c.toFixed(4)})  峰值 x=.25:${f(p1.y / A1)} x=.75:${f(p2.y / A1)}`);
  }
}
{
  const vn = new Vine({ gamma: 0.35 });
  const gap = 0.30;
  const rec = probe(vn, flicks([{ t0: 0, D, A: 0.04 }, { t0: gap, D: 0.12, A: 0.16 }]), 1.2, [0.2, 0.5, 0.8]);
  const out = [];
  [0.2, 0.5, 0.8].forEach((x, j) => {
    const pa = peakIn(rec[j].t, rec[j].u, D / 2 + x / c - 0.08, D / 2 + x / c + 0.08);
    const pb = peakIn(rec[j].t, rec[j].u, gap + 0.06 + x / c - 0.05, gap + 0.06 + x / c + 0.05);
    out.push(`x=${x}: 间隔=${((pb.t - pa.t) * 1000).toFixed(2)}ms`);
  });
  console.log(`同向两浪（先小慢 A=.04 D=.18，后大快 A=.16 D=.12，手上峰间隔=${((gap + 0.06 - D / 2) * 1000).toFixed(0)}ms）: ${out.join('  ')}`);
}

console.log('\n=== 事实2：固定端反相 / 自由端同相（x=0.5 处 出浪峰 vs 回波峰）===');
for (const far of ['fixed', 'free']) for (const gamma of [0, 0.35]) {
  const vn = new Vine({ gamma, far });
  const rec = probe(vn, flicks([{ t0: 0, D, A }]), 1.4, [0.5, 1.0, 0.97]);
  const p1 = peakIn(rec[0].t, rec[0].u, 0.2, 0.6), p2 = peakIn(rec[0].t, rec[0].u, 0.8, 1.2);
  const tip = maxAbsIn(rec[1].u, rec[1].t, 0, 1.4), near = maxAbsIn(rec[2].u, rec[2].t, 0, 1.4);
  console.log(`far=${far} gamma=${gamma}: 出=${f(p1.y / A)}A 回=${f(p2.y / A)}A  比值=${f(p2.y / p1.y)} (理论 ${far === 'fixed' ? '-' : '+'}${Math.exp(-gamma / c).toFixed(3)})  时间差=${(p2.t - p1.t).toFixed(4)}s(理论${(1 / c).toFixed(4)})  端点max|u|=${(tip / A).toFixed(3)}A  x=0.97处max|u|=${(near / A).toFixed(3)}A`);
}

console.log('\n=== 事实3：相遇处叠加（固定端；第一抖 +A，回波为负；第二抖 -A 同相 / +A 反相），目标 x*=0.6 ===');
function meet(opts, xs, sign2, t2, A2 = A, D2 = D) {
  const mk = () => new Vine(opts);
  const tEnd = t2 + D2 + 1.2;
  const both = probe(mk(), flicks([{ t0: 0, D, A }, { t0: t2, D: D2, A: sign2 * A2 }]), tEnd, xs);
  const only1 = probe(mk(), flicks([{ t0: 0, D, A }]), tEnd, xs);
  const only2 = probe(mk(), flicks([{ t0: t2, D: D2, A: sign2 * A2 }]), tEnd, xs);
  return { both, only1, only2 };
}
for (const [gamma, handB] of [[0, 0], [0.35, 0], [0.35, 1 / 3], [1.0, 0]]) {
  const xs = 0.6, t2 = (2 - 2 * xs) / c;
  const tm = t2 + D / 2 + xs / c; // 相遇时刻
  for (const s of [-1, +1]) {
    const r = meet({ gamma, handB }, [xs], s, t2);
    const w0 = tm - 0.2, w1 = tm + 0.2;
    const pb = maxAbsIn(r.both[0].u, r.both[0].t, w0, w1);
    const p1 = maxAbsIn(r.only1[0].u, r.only1[0].t, w0, w1);
    const p2 = maxAbsIn(r.only2[0].u, r.only2[0].t, w0, w1);
    // 线性检查：整段时间 both - (only1+only2)
    let dmax = 0; for (let i = 0; i < r.both[0].u.length; i++) dmax = Math.max(dmax, Math.abs(r.both[0].u[i] - r.only1[0].u[i] - r.only2[0].u[i]));
    console.log(`gamma=${gamma} handB=${handB.toFixed(2)} ${s < 0 ? '同相' : '反相'}: 相遇处峰=${(pb / A).toFixed(3)}A  新浪单独=${(p2 / A).toFixed(3)}A 回波单独=${(p1 / A).toFixed(3)}A  相遇/新浪单独=${(pb / p2).toFixed(3)}  相遇/手边单浪(A)=${(pb / A).toFixed(3)}  叠加线性残差=${dmax.toExponential(1)}`);
  }
}

console.log('\n=== 事实3b：全藤"相遇增益图"：同相相遇峰值 / A（A=手边单浪高度），不同阻尼方案 ===');
console.log('   （判定阈值必须 > 全藤任何位置的单浪峰值≈A，且 < 相遇峰值；所以这一列就是可用余量）');
for (const [gamma, handB, far] of [[0, 0, 'fixed'], [0.2, 0, 'fixed'], [0.35, 0, 'fixed'], [0.5, 0, 'fixed'], [0.7, 0, 'fixed'], [1.0, 0, 'fixed'], [0.35, 0, 'free']]) {
  const row = [];
  for (const xs of [0.2, 0.35, 0.5, 0.65, 0.8, 0.9]) {
    const t2 = (2 - 2 * xs) / c, tm = t2 + D / 2 + xs / c;
    const r = meet({ gamma, handB, far }, [xs], far === 'fixed' ? -1 : 1, t2);
    row.push(`x=${xs}:${(maxAbsIn(r.both[0].u, r.both[0].t, tm - 0.2, tm + 0.2) / A).toFixed(2)}`);
  }
  console.log(`gamma=${gamma} far=${far}: ${row.join('  ')}`);
}

console.log('\n=== 事实4：手不动=固定端再反射；顺势让=吸收；逆着顶=放大（x=0.3 处 入射回波峰 vs 再反射峰）===');
function handTest(gamma, alpha, delta, handB = 0, Dh = D) {
  const vn = new Vine({ gamma, handB });
  const Ae = A * Math.exp(-gamma * T);         // 回波到手时的预期幅度
  const th = T;                                 // 回波前沿到手时刻（脉冲起点）
  const hand = flicks([{ t0: 0, D, A }, { t0: th + delta - (Dh - D) / 2, D: Dh, A: -alpha * Ae }]);
  let eBefore = 0, eAfter = 0;
  const rec = { t: [], u: [] };
  run(vn, hand, 2.6, v => {
    rec.t.push(v.t); rec.u.push(v.at(0.3));
    if (Math.abs(v.t - 1.0) < v.dt / 2) eBefore = v.energy();
    if (Math.abs(v.t - (T + 0.45)) < v.dt / 2) eAfter = v.energy();
  });
  const tin = D / 2 + 1.7 / c, tout = D / 2 + 2.3 / c;
  const pin = peakIn(rec.t, rec.u, tin - 0.12, tin + 0.12);
  const pout = peakIn(rec.t, rec.u, tout - 0.16, tout + 0.16);
  const decay = Math.exp(-gamma * 0.6 / c);
  // 能量比按自由衰减归一
  const eRatio = eAfter / (eBefore * Math.exp(-2 * gamma * (T + 0.45 - 1.0)));
  return { r: pout.y / pin.y / decay, e: eRatio };
}
for (const gamma of [0, 0.35]) {
  console.log(`-- gamma=${gamma}（比值已除去沿途自然衰减；负=反相弹回）`);
  console.log(`  手不动:          再反射/入射 = ${f(handTest(gamma, 0, 0).r)}   剩余能量比=${handTest(gamma, 0, 0).e.toFixed(3)}`);
  console.log(`  顺势让(α=1,准时): 再反射/入射 = ${f(handTest(gamma, 1, 0).r)}   剩余能量比=${handTest(gamma, 1, 0).e.toFixed(3)}`);
  console.log(`  逆着顶(α=-1):    再反射/入射 = ${f(handTest(gamma, -1, 0).r)}   剩余能量比=${handTest(gamma, -1, 0).e.toFixed(3)}`);
}
console.log('-- 顺势让的容错（gamma=0.35）：行=幅度比 α，列=时机误差；格内= 剩余能量比（1=没吸收, 0=全吸收, >1=反而加了能量）');
const deltas = [-0.08, -0.05, 0, 0.05, 0.08];
console.log('   α \\ δ   ' + deltas.map(d => (d * 1000).toFixed(0).padStart(6) + 'ms').join(''));
for (const alpha of [0.5, 0.75, 1.0, 1.25, 1.5, 2.0]) {
  console.log(`   α=${alpha.toFixed(2)}  ` + deltas.map(d => handTest(0.35, alpha, d).e.toFixed(2).padStart(8)).join(''));
}
console.log('-- 同上，但玩家"让"的动作比来浪慢（手的动作 D=0.30s，来浪 D=0.18s）');
for (const alpha of [0.5, 0.75, 1.0, 1.25]) {
  console.log(`   α=${alpha.toFixed(2)}  ` + deltas.map(d => handTest(0.35, alpha, d, 0, 0.30).e.toFixed(2).padStart(8)).join(''));
}
console.log('-- 软手边界 handB 对应的实测反射系数（手目标不动；理论 rho=(1-b)/(1+b)）');
for (const b of [0, 0.1, 0.2, 1 / 3, 0.5, 0.75, 1]) {
  const r = handTest(0.35, 0, 0, b);
  // 手被来浪带动的最大偏移
  const vn = new Vine({ gamma: 0.35, handB: b });
  let dev = 0; run(vn, flicks([{ t0: 0, D, A }]), 2.2, v => { if (v.t > 0.5) dev = Math.max(dev, Math.abs(v.u[0])); });
  console.log(`   b=${b.toFixed(3)}: 再反射/入射=${f(r.r)} (理论 ${f(-(1 - b) / (1 + b))})  剩余能量比=${r.e.toFixed(3)}  手被回波带偏最大=${(dev / A).toFixed(3)}A`);
}

console.log('\n=== 事实5：时间差 = 落点。第二抖时刻 t2 → 相遇点 x = c*(T - t2)/2（gamma=0 与 0.35）===');
function envelopeArgmax(opts, t2, sign2, D2 = D, A2 = A) {
  const vn = new Vine(opts);
  const M = vn.M, env = new Float64Array(M + 1);
  const hand = flicks([{ t0: 0, D, A }, { t0: t2, D: D2, A: sign2 * A2 }]);
  const tA = t2, tB = Math.min(t2 + D2 + 1 / c, D / 2 + T - 0.02); // 回波回到手之前
  run(vn, hand, tB, v => { if (v.t >= tA) for (let i = 0; i <= M; i++) { const a = Math.abs(v.u[i]); if (a > env[i]) env[i] = a; } });
  let bi = 1; for (let i = 1; i < M; i++) if (env[i] > env[bi]) bi = i;
  const y0 = env[bi - 1], y1 = env[bi], y2 = env[bi + 1], den = y0 - 2 * y1 + y2;
  const off = den !== 0 ? 0.5 * (y0 - y2) / den : 0;
  return { x: (bi + off) / M, peak: y1, env };
}
for (const gamma of [0, 0.35]) {
  const row = [];
  for (const t2 of [0.30, 0.42, 0.54, 0.66, 0.78, 0.90]) {
    const pred = c * (T - t2) / 2;
    const r = envelopeArgmax({ gamma }, t2, -1);
    row.push(`t2=${t2.toFixed(2)}: 理论${pred.toFixed(3)} 实测${r.x.toFixed(3)} 峰${(r.peak / A).toFixed(2)}A`);
  }
  console.log(`gamma=${gamma}: ` + row.join(' | '));
}

console.log('\n=== 事实6：每往返等间隔抖 N 下 → 驻波；波节 k/N 处 vs 段中点（固定端，同向抖）===');
function standing(opts, N, Dp, K = 8, sign = () => 1, measureFrom = 5) {
  const vn = new Vine(opts);
  const list = [];
  for (let j = 0; j < K * N; j++) list.push({ t0: j * T / N, D: Dp, A: A * sign(j) });
  const nodes = [], mids = [];
  const off = opts.far === 'free' ? 0.5 : 0;
  for (let k = 1; k < N + (off ? 1 : 0); k++) nodes.push((k - off) / N);
  for (let k = 0; k < N; k++) mids.push((k + 0.5 + off) / N > 0.99 ? (k + off) / N : (k + 0.5 + off) / N);
  const xs = nodes.concat(mids);
  const rec = probe(vn, flicks(list), K * T, xs);
  const t0 = measureFrom * T, t1 = K * T;
  const nodeRms = nodes.map((x, j) => rms(rec[j].u, rec[j].t, t0, t1));
  const nodeMax = nodes.map((x, j) => maxAbsIn(rec[j].u, rec[j].t, t0, t1));
  const nodeMaxFirst = nodes.map((x, j) => maxAbsIn(rec[j].u, rec[j].t, 0, T));
  const midRms = mids.map((x, j) => rms(rec[nodes.length + j].u, rec[nodes.length + j].t, t0, t1));
  const midMax = mids.map((x, j) => maxAbsIn(rec[nodes.length + j].u, rec[nodes.length + j].t, t0, t1));
  const mean = a => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  return { nodes, nodeRms, nodeMax, nodeMaxFirst, midRms, midMax, mean };
}
for (const [label, opts] of [['gamma=0 硬手', { gamma: 0 }], ['gamma=0.2 硬手', { gamma: 0.2 }], ['gamma=0.35 硬手', { gamma: 0.35 }], ['gamma=0.35 软手b=1/3', { gamma: 0.35, handB: 1 / 3 }], ['gamma=1.0 硬手', { gamma: 1.0 }]]) {
  console.log(`-- ${label}  （Hann 脉冲 D=min(0.18, 0.9*T/N)；稳态取第 5–8 个往返）`);
  for (const N of [1, 2, 3, 4, 5]) {
    const Dp = Math.min(D, 0.9 * T / N);
    const r = standing(opts, N, Dp);
    if (N === 1) { console.log(`   N=1: 无内部波节；段中点 RMS=${(r.midRms[0] / A).toFixed(3)}A max=${(r.midMax[0] / A).toFixed(3)}A`); continue; }
    const per = r.nodes.map((x, j) => `${x.toFixed(3)}:${(r.nodeMax[j] / A).toFixed(2)}A`).join(' ');
    console.log(`   N=${N} 抖动间隔=${(T / N * 1000).toFixed(0)}ms: 波节RMS/波腹RMS=${(r.mean(r.nodeRms) / r.mean(r.midRms)).toFixed(3)}  波节max/波腹max=${(r.mean(r.nodeMax) / r.mean(r.midMax)).toFixed(3)}  波腹max=${(r.mean(r.midMax) / A).toFixed(2)}A  各波节稳态max|u|: ${per}  首个往返内波节max=${(Math.max(...r.nodeMaxFirst) / A).toFixed(2)}A`);
  }
}
console.log('-- 对照：远离波节的非对称位置（N=3, gamma=0.35 硬手）稳态 max|u| 沿藤分布');
{
  const N = 3, vn = new Vine({ gamma: 0.35 });
  const list = []; for (let j = 0; j < 8 * N; j++) list.push({ t0: j * T / N, D, A });
  const env = new Float64Array(vn.M + 1);
  run(vn, flicks(list), 8 * T, v => { if (v.t > 5 * T) for (let i = 0; i <= v.M; i++) env[i] = Math.max(env[i], Math.abs(v.u[i])); });
  const row = []; for (let i = 0; i <= 96; i += 8) row.push(`${(i / 96).toFixed(2)}:${(env[i] / A).toFixed(2)}`);
  console.log('   x:max|u|/A  ' + row.join(' '));
}
console.log('-- 自由端：同向等间隔抖 → 理论上"波节"移到 (k+½)/N，且只有正弦式抖动才真静');
for (const [label, Dfun] of [['窄脉冲 D=0.18', N => Math.min(D, 0.9 * T / N)], ['正弦式 D=T/N', N => T / N]]) {
  for (const N of [1, 2, 3]) {
    const r = standing({ gamma: 0.35, far: 'free' }, N, Dfun(N));
    console.log(`   自由端 ${label} N=${N}: (k-½)/N 处RMS/其余点RMS=${(r.mean(r.nodeRms) / r.mean(r.midRms)).toFixed(3)}  max比=${(r.mean(r.nodeMax) / r.mean(r.midMax)).toFixed(3)}  位置:${r.nodes.map(x => x.toFixed(3)).join(',')}`);
  }
}
console.log('-- 自由端：上下交替抖（每 T/(2N) 一下，正负交替）');
for (const N of [1, 2, 3]) {
  const vn = new Vine({ gamma: 0.35, far: 'free' });
  const list = []; const K = 8;
  for (let j = 0; j < K * 2 * N; j++) list.push({ t0: j * T / (2 * N), D: Math.min(D, 0.9 * T / (2 * N)), A: A * (j % 2 ? -1 : 1) });
  const nodes = []; for (let k = 1; k <= N; k++) nodes.push((k - 0.5) / N);
  const mids = []; for (let k = 1; k <= N; k++) mids.push(k / N);
  const rec = probe(vn, flicks(list), K * T, nodes.concat(mids));
  const nr = nodes.map((x, j) => rms(rec[j].u, rec[j].t, 5 * T, K * T)), mr = mids.map((x, j) => rms(rec[N + j].u, rec[N + j].t, 5 * T, K * T));
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  console.log(`   自由端交替抖 N=${N}（间隔 ${(T / (2 * N) * 1000).toFixed(0)}ms）: (k-½)/N 处RMS / k/N 处RMS = ${(mean(nr) / mean(mr)).toFixed(3)}`);
}
console.log('-- 正弦式抖动（固定端，D=T/N，手连续做正弦）对照');
for (const N of [2, 3]) {
  const r = standing({ gamma: 0.35 }, N, T / N);
  console.log(`   固定端 正弦式 N=${N}: 波节RMS/波腹RMS=${(r.mean(r.nodeRms) / r.mean(r.midRms)).toFixed(3)} 波腹max=${(r.mean(r.midMax) / A).toFixed(2)}A`);
}
