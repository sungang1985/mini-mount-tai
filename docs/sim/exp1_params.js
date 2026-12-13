'use strict';
// 实验 1/2：基础参数——波速、往返时间、阻尼衰减、质点数/子步数、CFL
const { Vine, hann, flicks, run, probe, peakIn, maxAbsIn, f } = require('./vine');

const A = 0.08, D = 0.18;
console.log('=== 1a. 单脉冲到对端并返回（M=96, dt=1/240, c=1/0.6, 对端固定, 硬握手）===');
for (const gamma of [0, 0.2, 0.35, 0.5, 0.7, 1.0]) {
  const vn = new Vine({ gamma });
  const rec = probe(vn, flicks([{ t0: 0, D, A }]), 8, [0.5, 0.05]);
  const T = 2 / vn.c;
  // x=0.5 处第 k 次经过：t = D/2 + (0.5 + k)/c
  const row = [];
  for (let k = 0; k < 8; k++) {
    const tc = D / 2 + (0.5 + k) / vn.c;
    const p = peakIn(rec[0].t, rec[0].u, tc - 0.15, tc + 0.15);
    row.push(f(p.y / A, 3));
  }
  // 回到手边（x=0.05 处回波）：t = D/2 + (2-0.05)/c
  const pr = peakIn(rec[1].t, rec[1].u, D / 2 + 1.95 / vn.c - 0.1, D / 2 + 1.95 / vn.c + 0.1);
  const p0 = peakIn(rec[0].t, rec[0].u, 0, 0.6);
  console.log(`gamma=${gamma.toFixed(2)}  x=0.5首峰时刻=${p0.t.toFixed(4)}s(理论${(D / 2 + 0.5 / vn.c).toFixed(4)})  x=0.05回波峰时刻=${pr.t.toFixed(4)}s(理论${(D / 2 + 1.95 / vn.c).toFixed(4)}) 回波/A=${f(pr.y / A)}`);
  console.log(`   x=0.5 各次经过峰值/A（出,回,出,回...）: ${row.join(' ')}`);
}

console.log('\n=== 1b. 整根藤 max|u| 低于 A 的 10%/5%/2% 的时刻（单脉冲，从抖动开始计）===');
function settle(vn, hand, tEnd, A, levels, tFrom = 0) {
  const last = levels.map(() => tFrom);
  run(vn, hand, tEnd, v => { const m = v.maxAbs(); levels.forEach((lv, j) => { if (m > lv * A) last[j] = v.t; }); });
  return last;
}
for (const [gamma, handB] of [[0.2, 0], [0.35, 0], [0.5, 0], [0.7, 0], [1.0, 0], [0.35, 1 / 3], [0.35, 0.5], [0.25, 1 / 3], [0.25, 0.5]]) {
  const vn = new Vine({ gamma, handB });
  const s = settle(vn, flicks([{ t0: 0, D, A }]), 20, A, [0.10, 0.05, 0.02]);
  const T = 2 / vn.c;
  console.log(`gamma=${gamma.toFixed(2)} handB=${handB.toFixed(2)}(rho≈${((1 - handB) / (1 + handB)).toFixed(2)})  <10%: ${s[0].toFixed(2)}s (${(s[0] / T).toFixed(1)}往返)  <5%: ${s[1].toFixed(2)}s (${(s[1] / T).toFixed(1)}往返)  <2%: ${s[2].toFixed(2)}s (${(s[2] / T).toFixed(1)}往返)`);
}

console.log('\n=== 1c. 质点数/步长对脉冲保真的影响（gamma=0，3 个往返后 x=0.5 处峰值/A 与到达时刻误差）===');
for (const D2 of [0.10, 0.18]) {
  for (const M of [32, 48, 64, 96, 128, 192]) {
    for (const hz of [120, 240, 480]) {
      const vn = new Vine({ M, gamma: 0, dt: 1 / hz });
      const C = vn.courant;
      if (C > 1) { console.log(`D=${D2} M=${M} ${hz}Hz Courant=${C.toFixed(2)} >1 跳过(不稳定)`); continue; }
      const rec = probe(vn, flicks([{ t0: 0, D: D2, A }]), 5, [0.5]);
      const tc = D2 / 2 + (0.5 + 6) / vn.c; // 第 7 次经过（3 个往返后）
      const p = peakIn(rec[0].t, rec[0].u, tc - 0.15, tc + 0.15);
      const p0 = peakIn(rec[0].t, rec[0].u, 0, 0.6);
      // 尾波：首次经过后的残余涟漪
      const rip = maxAbsIn(rec[0].u, rec[0].t, D2 / 2 + 0.5 / vn.c + D2 * 0.75, D2 / 2 + 1.5 / vn.c - D2 * 0.75);
      console.log(`D=${D2} M=${String(M).padStart(3)} ${hz}Hz Courant=${C.toFixed(3)} 脉宽=${(D2 * vn.c * M).toFixed(1)}格  首峰/A=${f(p0.y / A, 4)} 3往返后峰/A=${f(p.y / A, 4)} 时刻误差=${((p.t - tc) * 1000).toFixed(2)}ms 首过尾波/A=${(rip / A).toFixed(4)}`);
    }
  }
}

console.log('\n=== 1d. CFL：Courant 数跨越 1 时是否爆炸（M=96, c=1/0.6, gamma=0.35；5 秒后 max|u|/A）===');
for (const C of [0.5, 0.9, 0.99, 1.0, 1.01, 1.05, 1.2]) {
  const M = 96, c = 1 / 0.6;
  const dt = C / (c * M);
  const vn = new Vine({ M, c, dt, gamma: 0.35 });
  let mx = 0;
  run(vn, flicks([{ t0: 0, D, A }]), 5, v => { const m = v.maxAbs(); if (m > mx) mx = m; });
  console.log(`Courant=${C.toFixed(2)} dt=${(dt * 1000).toFixed(3)}ms(${(1 / dt).toFixed(0)}Hz)  全程max|u|/A=${isFinite(mx) ? (mx / A).toExponential(3) : 'Inf/NaN'}  ${mx / A < 3 ? '稳定' : '爆炸'}`);
}
console.log('\n=== 1e. 带 eta（频率相关阻尼）时的稳定边界：理论 C^2 + (gamma + 2*eta/dx^2)*dt < 1 ===');
for (const [M, hz] of [[96, 240], [96, 480], [64, 240], [128, 480]]) {
  const c = 1 / 0.6, dt = 1 / hz, dx = 1 / M, C = c * dt / dx;
  const etaMax = (1 - C * C) * dx * dx / (2 * dt);
  const res = [];
  for (const fr of [0.5, 0.9, 1.0, 1.1, 1.3]) {
    const vn = new Vine({ M, c, dt, gamma: 0, eta: etaMax * fr });
    let mx = 0;
    // 用含高频的方波式抖动激发格点模
    run(vn, t => (t < 0.05 ? A : 0), 6, v => { const m = v.maxAbs(); if (m > mx) mx = m; });
    res.push(`${fr}x:${mx / A < 5 ? '稳' : '炸'}`);
  }
  console.log(`M=${M} ${hz}Hz C=${C.toFixed(3)} 理论eta上限=${etaMax.toExponential(3)}  实测(eta=上限×k): ${res.join(' ')}`);
}

console.log('\n=== 1f. 不用固定步长、直接拿帧间隔当 dt 的后果（M=96）===');
for (const fps of [144, 120, 60, 30]) {
  const vn = new Vine({ M: 96, dt: 1 / fps, gamma: 0.35 });
  let mx = 0;
  run(vn, flicks([{ t0: 0, D, A }]), 3, v => { const m = v.maxAbs(); if (m > mx) mx = m; });
  console.log(`dt=1/${fps} Courant=${vn.courant.toFixed(2)}  max|u|/A=${isFinite(mx) ? (mx / A).toExponential(2) : 'Inf/NaN'} ${mx / A < 3 ? '稳定' : '爆炸'}`);
}
