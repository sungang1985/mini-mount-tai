'use strict';
// 实验 4：人手时机误差 → 叠浪落点偏移、驻波波节残余
const { Vine, hann, flicks, run, probe, peakIn, rms, maxAbsIn, f, rng } = require('./vine');
const A = 0.08;

// 相遇包络：返回 env[i] = 相遇窗口内 max|u|
function meetEnv(opts, D, t2, D2 = D, A2 = A) {
  const vn = new Vine(opts), M = vn.M, c = vn.c, T = 2 / c;
  const env = new Float64Array(M + 1);
  const hand = flicks([{ t0: 0, D, A }, { t0: t2, D: D2, A: -A2 }]);
  const tB = Math.min(t2 + D2 + 1 / c, T - 0.02);
  run(vn, hand, tB, v => { if (v.t >= t2) for (let i = 0; i <= M; i++) { const a = Math.abs(v.u[i]); if (a > env[i]) env[i] = a; } });
  return env;
}
function argmax(env) { const M = env.length - 1; let bi = 2; for (let i = 2; i < M - 1; i++) if (env[i] > env[bi]) bi = i; const y0 = env[bi - 1], y1 = env[bi], y2 = env[bi + 1], den = y0 - 2 * y1 + y2; return (bi + (den ? 0.5 * (y0 - y2) / den : 0)) / M; }
function zone(env, thr, around) { // 包络 >= thr 的连续区间（包含 around），返回 [lo, hi]（藤长比例）
  const M = env.length - 1; let i0 = Math.round(around * M);
  if (env[i0] < thr) return null;
  let a = i0, b = i0; while (a > 0 && env[a - 1] >= thr) a--; while (b < M && env[b + 1] >= thr) b++;
  // 线性细化边界
  const lo = a > 0 ? (a - (env[a] - thr) / (env[a] - env[a - 1])) / M : 0;
  const hi = b < M ? (b + (env[b] - thr) / (env[b] - env[b + 1])) / M : 1;
  return [lo, hi];
}
const at = (env, x) => { const M = env.length - 1, fi = x * M, i = Math.floor(fi), w = fi - i; return env[i] * (1 - w) + env[Math.min(M, i + 1)] * w; };

console.log('=== 4a. 叠浪狙击：第二抖时机误差 δ → 热点偏移、目标处峰值（固定端，gamma=0.35，目标 x*=0.5）===');
console.log('   表中 "目标处" = 目标脚下相遇窗口内 max|u| / A（A=手边单浪高度）；"热区" = 包络 ≥1.3A 的区间宽度');
const deltas = [-0.08, -0.05, -0.03, 0, 0.03, 0.05, 0.08];
for (const T of [1.2, 1.6, 2.0, 2.4]) {
  const c = 2 / T;
  for (const D of [0.12, 0.18, 0.25, 0.35]) {
    const xs = 0.5, t2n = (2 - 2 * xs) / c;
    const cells = [];
    let zoneW = 0;
    for (const d of deltas) {
      const env = meetEnv({ c, gamma: 0.35, M: 128, dt: 1 / 480 }, D, t2n + d);
      const xm = argmax(env);
      if (d === 0) { const z = zone(env, 1.3 * A, xm); zoneW = z ? z[1] - z[0] : 0; }
      cells.push(`${(d * 1000).toFixed(0).padStart(4)}ms:偏${((xm - xs) * 100).toFixed(1).padStart(5)}% 目标处${(at(env, xs) / A).toFixed(2)}`);
    }
    console.log(`T=${T}s D=${D}s 脉冲空间全宽=${(c * D * 100).toFixed(0)}%L 热区(≥1.3A)宽=${(zoneW * 100).toFixed(1)}%L | ${cells.join(' | ')}`);
  }
}

console.log('\n=== 4b. 给定判定阈值 θ（×A），±50/±80ms 误差下"仍能甩飞位于 x* 的目标"所需的目标半宽（藤长%）===');
console.log('   （目标脚下 [x*-w, x*+w] 内任一点包络≥θA 即甩飞；w=0 表示目标是一个点也够）');
for (const T of [1.2, 1.6, 2.0]) {
  const c = 2 / T;
  for (const D of [0.12, 0.18, 0.25, 0.35]) {
    const out = [];
    for (const th of [1.2, 1.3, 1.4, 1.5]) {
      const need = [];
      for (const dmax of [0.05, 0.08]) {
        let w = 0;
        for (const d of [-dmax, dmax]) {
          const env = meetEnv({ c, gamma: 0.35, M: 128, dt: 1 / 480 }, D, (2 - 2 * 0.5) / c + d);
          const xm = argmax(env); const z = zone(env, th * A, xm);
          if (!z) { w = Infinity; break; }
          const dist = 0.5 < z[0] ? z[0] - 0.5 : 0.5 > z[1] ? 0.5 - z[1] : 0;
          w = Math.max(w, dist);
        }
        need.push(isFinite(w) ? (w * 100).toFixed(1) : '打不出');
      }
      out.push(`θ=${th}: ±50→${need[0]}% ±80→${need[1]}%`);
    }
    console.log(`T=${T} D=${D}: ${out.join(' | ')}`);
  }
}

console.log('\n=== 4c. 友军安全距离：单次狙击（含 ±80ms 误差）时，包络 ≥ θf·A 的区域离目标最远多少（藤长%）===');
for (const T of [1.2, 2.0]) {
  const c = 2 / T;
  for (const D of [0.18, 0.25]) {
    const out = [];
    for (const thf of [1.1, 1.2, 1.3]) {
      let far = 0;
      for (const d of [-0.08, -0.05, 0, 0.05, 0.08]) {
        const env = meetEnv({ c, gamma: 0.35, M: 128, dt: 1 / 480 }, D, (2 - 2 * 0.5) / c + d);
        const M = env.length - 1;
        for (let i = 0; i <= M; i++) if (env[i] >= thf * A) far = Math.max(far, Math.abs(i / M - 0.5));
      }
      out.push(`θf=${thf}: ${(far * 100).toFixed(1)}%`);
    }
    console.log(`T=${T} D=${D}: ${out.join(' | ')}`);
  }
}

console.log('\n=== 4d. 驻波：每下抖动的时机带随机误差（均匀 ±δ），波节处残余 vs 波腹（30 组随机种子平均）===');
function standingJ(opts, N, Dp, delta, seed, K = 10, from = 5, tempo = 1) {
  const vn = new Vine(opts), M = vn.M, T = 2 / vn.c;
  const r = rng(seed), list = [];
  for (let j = 0; j < K * N; j++) list.push({ t0: 0.1 + j * T / N * tempo + (delta ? (2 * r() - 1) * delta : 0), D: Dp, A });
  const env = new Float64Array(M + 1), lo = new Float64Array(M + 1).fill(1e9), hi = new Float64Array(M + 1).fill(-1e9);
  run(vn, flicks(list), K * T, v => { if (v.t > from * T) for (let i = 0; i <= M; i++) { const x = v.u[i]; if (x < lo[i]) lo[i] = x; if (x > hi[i]) hi[i] = x; } });
  const dev = Array.from(lo, (l, i) => (hi[i] - l));   // 峰峰值
  return dev;
}
for (const [label, base] of [['gamma=0.35 硬手', { gamma: 0.35 }], ['gamma=0.35 软手(b=.4)', { gamma: 0.35, handB: 0.4, tauS: 0.25, tauLP: 0.8 }]]) {
  for (const T of [1.2, 2.0, 2.4]) {
    const c = 2 / T;
    for (const N of [2, 3]) for (const mode of ['脉冲D=.18', '宽抖D=T/N']) {
      const Dp = mode.startsWith('脉冲') ? 0.18 : T / N;
      const cells = [];
      for (const delta of [0, 0.03, 0.05, 0.08]) {
        let nodeW = 0, nodeB = 0, anti = 0; const S = delta ? 30 : 1;
        for (let s = 0; s < S; s++) {
          const dev = standingJ(Object.assign({ c, M: 96 }, base), N, Dp, delta, 1000 + s);
          const M = dev.length - 1;
          const nodes = []; for (let k = 1; k < N; k++) nodes.push(dev[Math.round(k * M / N)]);
          let mx = 0; for (let i = 4; i < M - 3; i++) mx = Math.max(mx, dev[i]);
          nodeW += Math.max(...nodes) / A; nodeB += Math.min(...nodes) / A; anti += mx / A;
        }
        cells.push(`±${(delta * 1000).toFixed(0)}ms: 波节峰峰 ${(nodeB / S).toFixed(2)}~${(nodeW / S).toFixed(2)}A / 波腹峰峰 ${(anti / S).toFixed(2)}A = ${(nodeB / anti).toFixed(2)}~${(nodeW / anti).toFixed(2)}`);
      }
      console.log(`${label} T=${T} N=${N} ${mode}(间隔${(T / N * 1000).toFixed(0)}ms): ${cells.join(' | ')}`);
    }
  }
}

console.log('\n=== 4e. 驻波：节拍整体偏快/偏慢（周期×k，无随机误差），gamma=0.35 硬手，N=2 ===');
for (const T of [1.2, 2.0]) {
  const c = 2 / T;
  for (const mode of ['脉冲D=.18', '宽抖D=T/N']) {
    const cells = [];
    for (const tempo of [0.92, 0.95, 0.97, 1.0, 1.03, 1.05, 1.08]) {
      const dev = standingJ({ c, gamma: 0.35 }, 2, mode.startsWith('脉冲') ? 0.18 : T / 2, 0, 1, 10, 5, tempo);
      const M = dev.length - 1; let mx = 0; for (let i = 4; i < M - 3; i++) mx = Math.max(mx, dev[i]);
      cells.push(`×${tempo}: ${(dev[M / 2] / A).toFixed(2)}/${(mx / A).toFixed(2)}`);
    }
    console.log(`T=${T} ${mode}: 波节峰峰/波腹峰峰(单位A)  ${cells.join('  ')}`);
  }
}
