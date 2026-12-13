'use strict';
// 实验 6：残波——随机连抖 5 秒后多久静下来；各种阻尼手段对可读性与回波玩法的代价
const { Vine, hann, flicks, run, probe, peakIn, maxAbsIn, f, rng } = require('./vine');
const A = 0.08, c = 1 / 0.6, T = 2 / c;

function session(seed) { // 每 0.4s 随机抖一下，持续 5s
  const r = rng(seed), list = [];
  for (let j = 0; j * 0.4 < 5; j++) list.push({ t0: j * 0.4 + r() * 0.08, D: 0.12 + r() * 0.13, A: A * (0.4 + 0.6 * r()) * (r() < 0.5 ? -1 : 1) });
  const tLast = Math.max(...list.map(q => q.t0 + q.D));
  return { list, tLast };
}
function residual(opts, seeds = 20, relaxAfter = false) {
  let s10 = 0, s5 = 0, s2 = 0, bg = 0, rmsPlay = 0;
  for (let s = 0; s < seeds; s++) {
    const { list, tLast } = session(100 + s);
    const vn = new Vine(opts), hand = flicks(list);
    let l10 = tLast, l5 = tLast, l2 = tLast, bgSum = 0, bgN = 0, rs = 0, rn = 0;
    const starts = list.map(q => q.t0);
    run(vn, hand, tLast + 25, v => {
      if (relaxAfter && v.t > tLast) { v.handB = 1; v.tauS = 0.35; v.tauLP = 1.0; }
      if (v.t > tLast) { const m = v.maxAbs(); if (m > 0.10 * A) l10 = v.t; if (m > 0.05 * A) l5 = v.t; if (m > 0.02 * A) l2 = v.t; }
      else if (v.t > 1.5) {
        let e = 0; for (let i = 1; i <= v.M; i++) e += v.u[i] * v.u[i]; rs += Math.sqrt(e / v.M) / A; rn++;
        for (const t0 of starts) if (Math.abs(v.t - t0) < v.dt / 2) { bgSum += v.maxAbs() / A; bgN++; }
      }
    });
    s10 += l10 - tLast; s5 += l5 - tLast; s2 += l2 - tLast; bg += bgSum / Math.max(1, bgN); rmsPlay += rs / rn;
  }
  return { t10: s10 / seeds, t5: s5 / seeds, t2: s2 / seeds, bg: bg / seeds, rms: rmsPlay / seeds };
}
// 玩法代价：x=0.5 同相相遇增益（相对 A）、N=2 驻波波腹 max
function cost(opts) {
  const D = 0.18, xs = 0.5, t2 = (2 - 2 * xs) / c;
  const vn = new Vine(opts); let pk = 0;
  run(vn, flicks([{ t0: 0, D, A }, { t0: t2, D, A: -A }]), t2 + D + 0.5, v => { if (v.t > t2 + 0.15) pk = Math.max(pk, Math.abs(v.at(xs))); });
  const v1 = new Vine(opts); let p1 = 0, pe = 0;
  run(v1, flicks([{ t0: 0, D, A }]), 1.15, v => { if (v.t < 0.6) p1 = Math.max(p1, Math.abs(v.at(xs))); else pe = Math.max(pe, Math.abs(v.at(xs))); });
  const v2 = new Vine(opts); const list = []; for (let j = 0; j < 16; j++) list.push({ t0: j * T / 2, D, A });
  let anti = 0; run(v2, flicks(list), 8 * T, v => { if (v.t > 5 * T) anti = Math.max(anti, Math.abs(v.at(0.25)), Math.abs(v.at(0.75))); });
  return { meet: pk / A, out: p1 / A, echo: pe / A, anti: anti / A };
}
const soft = { handB: 0.4, tauS: 0.25, tauLP: 0.8 };
const cfgs = [
  ['gamma=0.20 硬手', { gamma: 0.2 }],
  ['gamma=0.35 硬手', { gamma: 0.35 }],
  ['gamma=0.50 硬手', { gamma: 0.5 }],
  ['gamma=0.70 硬手', { gamma: 0.7 }],
  ['gamma=1.00 硬手', { gamma: 1.0 }],
  ['gamma=0.20 软手b=.4', Object.assign({ gamma: 0.2 }, soft)],
  ['gamma=0.35 软手b=.4', Object.assign({ gamma: 0.35 }, soft)],
  ['gamma=0.35 软手b=.6', Object.assign({ gamma: 0.35 }, soft, { handB: 0.6 })],
  ['gamma=0.35 硬手 eta=5e-4', { gamma: 0.35, eta: 5e-4 }],
  ['gamma=0.35 硬手 eta=1e-3', { gamma: 0.35, eta: 1e-3 }],
  ['gamma=0.35 硬手 eta=2e-3', { gamma: 0.35, eta: 2e-3 }],
  ['gamma=0.25 软手b=.4 eta=5e-4', Object.assign({ gamma: 0.25, eta: 5e-4 }, soft)],
  ['gamma=0.30 软手b=.4 eta=1e-3', Object.assign({ gamma: 0.30, eta: 1e-3 }, soft)],
  ['gamma=0.35 硬手 +静噪', { gamma: 0.35, squelchE: 'auto', squelchG: 3 }],
  ['gamma=0.35 软手b=.4 +静噪', Object.assign({ gamma: 0.35, squelchE: 'auto', squelchG: 3 }, soft)],
  ['gamma=0.35 硬手 干摩擦mu=0.2', { gamma: 0.35, coulomb: 0.2 }],
  ['gamma=0.35 硬手 干摩擦mu=0.5', { gamma: 0.35, coulomb: 0.5 }],
];
// 静噪阈值：参考脉冲能量 × 0.15^2（约等于"全藤只剩 0.15A 级别的残波"）
let Eref = 0; { const v = new Vine({ gamma: 0 }); run(v, flicks([{ t0: 0, D: 0.18, A }]), 0.4); Eref = v.energy(); }
console.log(`参考脉冲(A, D=0.18)能量 Eref=${Eref.toExponential(3)}；静噪阈值 E0 = Eref×0.15² = ${(Eref * 0.0225).toExponential(3)}`);
console.log('=== 6a. 随机连抖 5s（每 0.4s 一下，幅度 0.4–1.0A，正负随机，D=0.12–0.25s；20 组种子平均）===');
console.log('配置'.padEnd(30) + ' 停手后静到<10%A  <5%A   <2%A | 游玩中全藤RMS/A  新抖前背景max/A | 玩法代价: x=.5出浪 回波 同相相遇峰 N=2驻波波腹');
for (const [label, o] of cfgs) {
  const opts = Object.assign({}, o); if (opts.squelchE === 'auto') opts.squelchE = Eref * 0.0225;
  const r = residual(opts), k = cost(opts);
  console.log(`${label.padEnd(30)}   ${r.t10.toFixed(2)}s (${(r.t10 / T).toFixed(1)}往返)  ${r.t5.toFixed(2)}s  ${r.t2.toFixed(2)}s |     ${r.rms.toFixed(3)}          ${r.bg.toFixed(2)}        |    ${k.out.toFixed(2)}A  ${k.echo.toFixed(2)}A   ${k.meet.toFixed(2)}A     ${k.anti.toFixed(2)}A`);
}
{
  const r = residual(Object.assign({ gamma: 0.35 }, soft), 20, true);
  console.log(`${'gamma=0.35 软手 + 停手后完全松腕(b=1)'.padEnd(30)}   ${r.t10.toFixed(2)}s (${(r.t10 / T).toFixed(1)}往返)  ${r.t5.toFixed(2)}s  ${r.t2.toFixed(2)}s`);
  const r2 = residual({ gamma: 0.35 }, 20, true);
  console.log(`${'gamma=0.35 硬手 + 停手后完全松腕(b=1)'.padEnd(30)}   ${r2.t10.toFixed(2)}s (${(r2.t10 / T).toFixed(1)}往返)  ${r2.t5.toFixed(2)}s  ${r2.t2.toFixed(2)}s`);
}

console.log('\n=== 6b. 频率相关阻尼 eta 对脉冲的影响（gamma=0.35 硬手）：x=0.5 处 出浪峰/回波峰（单位 A）与回波半高宽变化 ===');
function fwhm(ts, us, t0, t1) { let pk = 0; for (let i = 0; i < ts.length; i++) if (ts[i] >= t0 && ts[i] <= t1) pk = Math.max(pk, Math.abs(us[i])); let a = null, b = null; for (let i = 0; i < ts.length; i++) if (ts[i] >= t0 && ts[i] <= t1 && Math.abs(us[i]) >= pk / 2) { if (a === null) a = ts[i]; b = ts[i]; } return b - a; }
for (const eta of [0, 2.5e-4, 5e-4, 1e-3, 2e-3, 4e-3]) {
  const cells = [];
  for (const D of [0.10, 0.18, 0.30]) {
    const rec = probe(new Vine({ gamma: 0.35, eta }), flicks([{ t0: 0, D, A }]), 1.3, [0.5])[0];
    const t1 = D / 2 + 0.5 / c, t2 = D / 2 + 1.5 / c;
    const p1 = maxAbsIn(rec.u, rec.t, t1 - 0.2, t1 + 0.2), p2 = maxAbsIn(rec.u, rec.t, t2 - 0.2, t2 + 0.2);
    cells.push(`D=${D}: 出${(p1 / A).toFixed(2)} 回${(p2 / A).toFixed(2)} 回波宽×${(fwhm(rec.t, rec.u, t2 - 0.25, t2 + 0.25) / (D / 2)).toFixed(2)}`);
  }
  // 高频抖动共振：10Hz 0.25A 持续 3s，x=0.3 处 max|u|
  const v = new Vine({ gamma: 0.35, eta }); let mx = 0;
  run(v, t => (t < 3 ? 0.25 * A * Math.sin(2 * Math.PI * 10 * t) : 0), 3.2, q => { mx = Math.max(mx, Math.abs(q.at(0.3))); });
  // 6Hz
  const v6 = new Vine({ gamma: 0.35, eta }); let m6 = 0;
  run(v6, t => (t < 3 ? 0.4 * A * Math.sin(2 * Math.PI * 5.833 * t) : 0), 3.2, q => { m6 = Math.max(m6, Math.abs(q.at(0.3))); });
  console.log(`eta=${eta.toExponential(1)}: ${cells.join(' | ')} | 10Hz×0.25A 共振3s后 x=.3 max=${(mx / A).toFixed(2)}A | 5.83Hz(7次谐波)×0.4A: ${(m6 / A).toFixed(2)}A`);
}

console.log('\n=== 6c. 干摩擦（幅度相关阻尼）是否破坏叠加：x=0.5 处 单浪峰/手幅 随手幅变化（线性系统应为常数）===');
for (const mu of [0, 0.2, 0.5, 1.0]) {
  const cells = [];
  for (const amp of [0.25, 0.5, 1.0, 2.0]) {
    const rec = probe(new Vine({ gamma: 0.35, coulomb: mu }), flicks([{ t0: 0, D: 0.18, A: A * amp }]), 1.3, [0.5])[0];
    const p1 = maxAbsIn(rec.u, rec.t, 0.2, 0.6), p2 = maxAbsIn(rec.u, rec.t, 0.8, 1.25);
    cells.push(`${amp}A: 出${(p1 / (A * amp)).toFixed(2)} 回${(p2 / (A * amp)).toFixed(2)}`);
  }
  console.log(`mu=${mu}: ${cells.join(' | ')}`);
}

console.log('\n=== 6d. 静噪（全藤能量低于阈值时追加阻尼）对正常玩法的影响：单个 0.3A 小浪的出/回波峰 ===');
for (const [label, o] of [['无静噪', { gamma: 0.35 }], ['静噪 E0=Eref×0.15² G=3', { gamma: 0.35, squelchE: Eref * 0.0225, squelchG: 3 }], ['静噪 E0=Eref×0.3² G=3', { gamma: 0.35, squelchE: Eref * 0.09, squelchG: 3 }]]) {
  const cells = [];
  for (const amp of [0.15, 0.3, 0.5, 1.0]) {
    const rec = probe(new Vine(o), flicks([{ t0: 0, D: 0.18, A: A * amp }]), 1.3, [0.5])[0];
    cells.push(`${amp}A: 出${(maxAbsIn(rec.u, rec.t, 0.2, 0.6) / (A * amp)).toFixed(2)} 回${(maxAbsIn(rec.u, rec.t, 0.8, 1.25) / (A * amp)).toFixed(2)}`);
  }
  console.log(`${label}: ${cells.join(' | ')}`);
}
