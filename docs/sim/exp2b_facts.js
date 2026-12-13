'use strict';
// 事实 1 复核 + 事实 4/6 的补充测量（AC 量、细时间网格、软手副作用）
const { Vine, hann, flicks, run, probe, peakIn, rms, maxAbsIn, f } = require('./vine');
const c = 1 / 0.6, T = 2 / c, A = 0.08, D = 0.18;
const std = (ys, ts, t0, t1) => { let s = 0, s2 = 0, n = 0; for (let i = 0; i < ys.length; i++) if (ts[i] >= t0 && ts[i] <= t1) { s += ys[i]; s2 += ys[i] * ys[i]; n++; } const m = s / n; return Math.sqrt(Math.max(0, s2 / n - m * m)); };
const p2p = (ys, ts, t0, t1) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < ys.length; i++) if (ts[i] >= t0 && ts[i] <= t1) { if (ys[i] < lo) lo = ys[i]; if (ys[i] > hi) hi = ys[i]; } return hi - lo; };

console.log('=== 事实1 复核（修正了取峰窗口）===');
for (const gamma of [0, 0.35]) for (const [A1, D1] of [[0.01, 0.18], [0.30, 0.18], [0.08, 0.10], [0.08, 0.30]]) {
  const vn = new Vine({ gamma });
  const rec = probe(vn, flicks([{ t0: 0, D: D1, A: A1 }]), 0.9, [0.25, 0.75]);
  const p1 = peakIn(rec[0].t, rec[0].u, 0, 0.45), p2 = peakIn(rec[1].t, rec[1].u, D1 / 2 + 0.75 / c - 0.1, D1 / 2 + 0.75 / c + 0.1);
  console.log(`gamma=${gamma} A=${A1.toFixed(2)} D=${D1.toFixed(2)} 实测波速=${(0.5 / (p2.t - p1.t)).toFixed(4)} L/s (设定 ${c.toFixed(4)}) 偏差=${((0.5 / (p2.t - p1.t) / c - 1) * 100).toFixed(2)}%`);
}

console.log('\n=== 事实4 补充：顺势让的时机容差（细网格）。来浪 D_in，手的让动作 D_h，α=1 ===');
function handTest(gamma, alpha, delta, Din, Dh, handB = 0) {
  const vn = new Vine({ gamma, handB });
  const Ae = A * Math.exp(-gamma * T);
  const hand = flicks([{ t0: 0, D: Din, A }, { t0: T + delta - (Dh - Din) / 2, D: Dh, A: -alpha * Ae }]);
  let eB = 0, eA = 0; const rec = { t: [], u: [] };
  const tA = T + Math.max(Din, Dh) + 0.2;
  run(vn, hand, tA + 0.5, v => { rec.t.push(v.t); rec.u.push(v.at(0.3)); if (Math.abs(v.t - 1.0) < v.dt / 2) eB = v.energy(); if (Math.abs(v.t - tA) < v.dt / 2) eA = v.energy(); });
  const tin = Din / 2 + 1.7 / c, tout = Din / 2 + 2.3 / c;
  const pin = maxAbsIn(rec.u, rec.t, tin - Din / 2, tin + Din / 2), pout = maxAbsIn(rec.u, rec.t, tout - Din / 2 - 0.1, tout + Din / 2 + 0.1);
  return { amp: pout / pin / Math.exp(-gamma * 0.6 / c), e: eA / (eB * Math.exp(-2 * gamma * (tA - 1.0))) };
}
const ds = [0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.065, 0.08];
console.log('   δ(ms):            ' + ds.map(d => (d * 1000).toFixed(0).padStart(6)).join(''));
for (const [Din, Dh] of [[0.12, 0.12], [0.18, 0.18], [0.30, 0.30], [0.45, 0.45], [0.18, 0.30]]) {
  console.log(`   D_in=${Din} D_h=${Dh} 再反射峰/入射峰: ` + ds.map(d => handTest(0.35, 1, d, Din, Dh).amp.toFixed(2).padStart(6)).join(''));
  console.log(`   D_in=${Din} D_h=${Dh} 剩余能量比:     ` + ds.map(d => handTest(0.35, 1, d, Din, Dh).e.toFixed(2).padStart(6)).join(''));
}

console.log('\n=== 软手边界：tauS 的影响与"悬停下垂"副作用（gamma=0.35, 目标 rho=0.5 → b=1/3）===');
for (const tauS of [0.1, 0.2, 0.35, 0.6, 1.0, 1e9]) for (const Din of [0.18, 0.30]) {
  const vn = new Vine({ gamma: 0.35, handB: 1 / 3, tauS });
  const rec = { t: [], u: [] };
  run(vn, flicks([{ t0: 0, D: Din, A }]), 2.6, v => { rec.t.push(v.t); rec.u.push(v.at(0.3)); });
  const tin = Din / 2 + 1.7 / c, tout = Din / 2 + 2.3 / c;
  const pin = peakIn(rec.t, rec.u, tin - 0.1, tin + 0.1), pout = peakIn(rec.t, rec.u, tout - 0.15, tout + 0.15);
  // 悬停：手阶跃到 A 并保持，看手节点最低掉到多少、多久回到 0.95A
  const v2 = new Vine({ gamma: 0.35, handB: 1 / 3, tauS });
  let minU = 1e9, tRec = 0, emitted = 0;
  run(v2, t => A * Math.min(1, t / 0.1), 6, v => { if (v.t > 0.3) { if (v.u[0] < minU) minU = v.u[0]; if (v.u[0] < 0.95 * A) tRec = v.t; } });
  console.log(`   tauS=${tauS > 1e6 ? '∞' : tauS} D=${Din}: 实测反射=${f(pout.y / pin.y / Math.exp(-0.35 * 0.6 / c))}  |  手抬到 A 悬停：手节点最低=${(minU / A).toFixed(2)}A，回到≥0.95A 的时刻=${tRec.toFixed(2)}s，6s 末=${(v2.u[0] / A).toFixed(3)}A`);
}
console.log('   （硬手对照：悬停时手节点恒为 A）');

console.log('\n=== 事实6 补充：用交流量（去均值的标准差、峰峰值）衡量波节；并量"安全区"宽度 ===');
function standingEnv(opts, N, Dp, K = 9, from = 6, signFn = j => 1, perRound = N, jitter = null) {
  const vn = new Vine(opts);
  const list = [];
  for (let j = 0; j < K * perRound; j++) list.push({ t0: j * T2(opts) / perRound + (jitter ? jitter(j) : 0), D: Dp, A: A * signFn(j) });
  const M = vn.M, lo = new Float64Array(M + 1).fill(1e9), hi = new Float64Array(M + 1).fill(-1e9), s1 = new Float64Array(M + 1), s2 = new Float64Array(M + 1);
  let n = 0;
  const TT = T2(opts);
  run(vn, flicks(list), K * TT, v => { if (v.t > from * TT) { n++; for (let i = 0; i <= M; i++) { const x = v.u[i]; if (x < lo[i]) lo[i] = x; if (x > hi[i]) hi[i] = x; s1[i] += x; s2[i] += x * x; } } });
  const pp = Array.from(lo, (l, i) => hi[i] - l), sd = Array.from(s1, (s, i) => Math.sqrt(Math.max(0, s2[i] / n - (s / n) ** 2)));
  return { pp, sd, M };
}
function T2(opts) { return 2 / (opts.c ?? c); }
for (const [label, opts] of [['gamma=0.2 硬手', { gamma: 0.2 }], ['gamma=0.35 硬手', { gamma: 0.35 }], ['gamma=0.35 软手b=1/3', { gamma: 0.35, handB: 1 / 3 }], ['gamma=1.0 硬手', { gamma: 1.0 }]]) {
  console.log(`-- ${label}`);
  for (const N of [2, 3, 4, 5]) for (const mode of ['脉冲', '正弦']) {
    const Dp = mode === '脉冲' ? Math.min(D, 0.9 * T / N) : T / N;
    const r = standingEnv(opts, N, Dp);
    const M = r.M;
    const ppMax = Math.max(...r.pp.slice(4, M - 3));
    const nodes = []; for (let k = 1; k < N; k++) nodes.push(Math.round(k * M / N));
    const nodePP = nodes.map(i => r.pp[i] / 2 / A);
    // 安全区：波节附近 峰峰/2 < 0.5×波腹(峰峰/2) 的连续宽度
    const widths = nodes.map(i => { let a = i, b = i; while (a > 1 && r.pp[a - 1] < 0.5 * ppMax) a--; while (b < M - 1 && r.pp[b + 1] < 0.5 * ppMax) b++; return r.pp[i] < 0.5 * ppMax ? (b - a + 1) / M : 0; });
    console.log(`   N=${N} ${mode}(D=${Dp.toFixed(2)}): 波腹半峰峰=${(ppMax / 2 / A).toFixed(2)}A  波节半峰峰: ${nodes.map((i, j) => `${(i / M).toFixed(2)}→${nodePP[j].toFixed(2)}A`).join(' ')}  波节/波腹=${(Math.max(...nodePP) / (ppMax / 2 / A)).toFixed(2)}(最差) ${(Math.min(...nodePP) / (ppMax / 2 / A)).toFixed(2)}(最好)  低于半幅的安全区宽度(藤长%): ${widths.map(w => (w * 100).toFixed(1)).join(', ')}`);
  }
}
console.log('-- 自由端（gamma=0.35 硬手）：同向抖 vs 上下交替抖，交流量');
for (const N of [1, 2, 3]) {
  for (const [mode, perRound, signFn, Dp] of [['同向脉冲', N, j => 1, Math.min(D, 0.9 * T / N)], ['同向正弦', N, j => 1, T / N], ['交替脉冲', 2 * N, j => (j % 2 ? -1 : 1), Math.min(D, 0.9 * T / (2 * N))]]) {
    const r = standingEnv({ gamma: 0.35, far: 'free' }, N, Dp, 9, 6, signFn, perRound);
    const M = r.M, ppMax = Math.max(...r.pp.slice(4));
    const half = []; for (let k = 1; k <= N; k++) half.push(Math.round((k - 0.5) * M / N));
    const whole = []; for (let k = 1; k <= N; k++) whole.push(Math.round(k * M / N));
    console.log(`   自由端 N=${N} ${mode}: 最大半峰峰=${(ppMax / 2 / A).toFixed(2)}A  (k-½)/N 处: ${half.map(i => (r.pp[i] / 2 / A).toFixed(2)).join(',')}A   k/N 处: ${whole.map(i => (r.pp[i] / 2 / A).toFixed(2)).join(',')}A`);
  }
}
module.exports = { standingEnv };
