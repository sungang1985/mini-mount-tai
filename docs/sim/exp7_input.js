'use strict';
// 实验 7：固定步长累加器的帧率无关性 + 输入采样（零阶保持 / 线性插值 / 低通）
const { Vine, hann, flicks, run, probe, peakIn, maxAbsIn, f, rng } = require('./vine');
const A = 0.08, c = 1 / 0.6, T = 2 / c;

// 游戏主循环的忠实模拟：frameTimes[] 为每帧时间戳；每帧读一次指针 → 累加器 → 若干固定子步
// mode: 'zoh' 子步内手直接跳到新采样；'lin' 子步内从上一采样线性走到新采样
// lp: 一阶低通时间常数（0=不用），作用在插值之后（每子步）
function gameLoop(vine, pointer, frameTimes, { mode = 'lin', lp = 0, quant = 0, maxSub = 1e9 } = {}, onStep, onFrame) {
  const dt = vine.dt; let acc = 0, hPrev = 0, hf = 0, tPrev = 0;
  for (const tf of frameTimes) {
    let H = pointer(tf); if (quant > 0) H = Math.round(H / quant) * quant;
    acc += tf - tPrev; tPrev = tf;
    let n = Math.floor(acc / dt + 1e-9); if (n > maxSub) { n = maxSub; acc = n * dt; }
    acc -= n * dt;
    for (let s = 1; s <= n; s++) {
      let h = mode === 'lin' ? hPrev + (H - hPrev) * s / n : H;
      if (lp > 0) { hf += (h - hf) * (1 - Math.exp(-dt / lp)); h = hf; }
      vine.step(h); if (onStep) onStep(vine);
    }
    hPrev = H;
    if (onFrame) onFrame(vine, acc / dt, tf);
  }
}
const framesAt = (fps, tEnd, phase = 0) => { const a = []; for (let k = 1; k / fps + phase <= tEnd; k++) a.push(k / fps + phase); return a; };
function irregular(tEnd, seed) { const r = rng(seed), a = []; let t = 0; while (t < tEnd) { let d = 1 / 60; const q = r(); if (q < 0.08) d = 2 / 60; else if (q < 0.10) d = 4 / 60; else d += (r() - 0.5) * 0.004; t += d; a.push(t); } return a; }

function measure(vineOpts, frameTimes, loopOpts, pointer, x, tEnd) {
  const vn = new Vine(vineOpts); const rec = { t: [], u: [], v: [] };
  let jag = 0, vPrev = 0, amax = 0, vmax = 0;
  const on = v => {
    rec.t.push(v.t); rec.u.push(v.at(x)); const vel = v.vAt(x); rec.v.push(vel);
    const a = Math.abs(vel - vPrev) / v.dt; vPrev = vel; if (a > amax) amax = a; if (Math.abs(vel) > vmax) vmax = Math.abs(vel);
    for (let i = 2; i < v.M - 1; i++) { const k = Math.abs(v.u[i - 1] - 2 * v.u[i] + v.u[i + 1]); if (k > jag) jag = k; }
  };
  if (frameTimes) gameLoop(vn, pointer, frameTimes.filter(t => t <= tEnd), loopOpts, on); else run(vn, pointer, tEnd, on);
  return { vn, rec, jag, amax, vmax };
}

console.log('=== 7a. 帧率无关性：同一条手的轨迹（两下抖，目标 x=0.5 同相相遇），不同渲染帧率；物理 dt=1/240, M=96, gamma=0.35 ===');
{
  const D = 0.18, xs = 0.5, t2 = (2 - 2 * xs) / c;
  const pointer = flicks([{ t0: 0.02, D, A }, { t0: 0.02 + t2, D, A: -A }]);
  const tEnd = 1.5;
  const ref = measure({ gamma: 0.35 }, null, null, pointer, xs, tEnd);
  const pRef1 = peakIn(ref.rec.t, ref.rec.u, 0.2, 0.55), pRefM = peakIn(ref.rec.t, ref.rec.u, 0.6, 1.1);
  console.log(`参考(每子步直接求手位置): 首浪峰=${(pRef1.y / A).toFixed(4)}A @${pRef1.t.toFixed(4)}s  相遇峰=${(Math.abs(pRefM.y) / A).toFixed(4)}A @${pRefM.t.toFixed(4)}s`);
  const cases = [['30fps', framesAt(30, tEnd)], ['30fps(相位+17ms)', framesAt(30, tEnd, 0.0167)], ['60fps', framesAt(60, tEnd)], ['60fps(相位+8ms)', framesAt(60, tEnd, 0.0083)], ['90fps', framesAt(90, tEnd)], ['120fps', framesAt(120, tEnd)], ['144fps', framesAt(144, tEnd)], ['240fps', framesAt(240, tEnd)], ['60fps抖动+掉帧', irregular(tEnd, 7)], ['60fps抖动+掉帧#2', irregular(tEnd, 8)]];
  for (const mode of ['lin', 'zoh']) for (const [label, ft] of cases) {
    const m = measure({ gamma: 0.35 }, ft, { mode }, pointer, xs, tEnd);
    const p1 = peakIn(m.rec.t, m.rec.u, 0.2, 0.55), pM = peakIn(m.rec.t, m.rec.u, 0.6, 1.1);
    // 与参考在相同物理步数处比较整条时间序列
    let dmax = 0; const n = Math.min(m.rec.u.length, ref.rec.u.length); for (let i = 0; i < n; i++) dmax = Math.max(dmax, Math.abs(m.rec.u[i] - ref.rec.u[i]));
    console.log(`[${mode}] ${label.padEnd(18)} 首浪峰=${(p1.y / A).toFixed(4)}A (${((p1.y / pRef1.y - 1) * 100).toFixed(2)}%) 到达时刻差=${((p1.t - pRef1.t) * 1000).toFixed(2)}ms | 相遇峰=${(Math.abs(pM.y) / A).toFixed(4)}A (${((pM.y / pRefM.y - 1) * 100).toFixed(2)}%) 时刻差=${((pM.t - pRefM.t) * 1000).toFixed(2)}ms | x=.5 全程 max|Δu|=${(dmax / A).toFixed(4)}A`);
  }
}

console.log('\n=== 7a2. 对照：同一串 60Hz 指针采样（已知时间戳的事件流），渲染帧率不同 → 物理结果差异 ===');
{
  // 指针事件 60Hz；每个渲染帧把"自上帧以来到达的事件"按时间戳喂给物理（子步内线性插值到各事件）
  const D = 0.18, pointer = flicks([{ t0: 0.02, D, A }]);
  const evT = framesAt(60, 1.2);
  function runEv(fps) {
    const vn = new Vine({ gamma: 0.35 }); const rec = { t: [], u: [] };
    const dt = vn.dt; let ei = 0, hPrev = 0, tHand = 0, hTarget = 0, tTarget = 0;
    // 物理时间落后于事件流：每子步的手位置 = 事件序列在该物理时刻的线性插值
    const handAt = t => { while (ei < evT.length - 1 && evT[ei + 1] <= t) ei++; const t0 = evT[ei], t1 = evT[Math.min(ei + 1, evT.length - 1)]; if (t <= evT[0]) return pointer(evT[0]) * t / evT[0]; if (t1 === t0) return pointer(t0); const w = (t - t0) / (t1 - t0); return pointer(t0) * (1 - w) + pointer(t1) * Math.min(1, w); };
    let acc = 0, tp = 0;
    for (const tf of framesAt(fps, 1.2)) { acc += tf - tp; tp = tf; const n = Math.floor(acc / dt + 1e-9); acc -= n * dt; for (let s = 0; s < n; s++) { vn.step(handAt(vn.t + dt)); rec.t.push(vn.t); rec.u.push(vn.at(0.5)); } }
    return rec;
  }
  const r60 = runEv(60);
  for (const fps of [30, 60, 120, 144]) { const r = runEv(fps); let d = 0; const n = Math.min(r.u.length, r60.u.length); for (let i = 0; i < n; i++) d = Math.max(d, Math.abs(r.u[i] - r60.u[i])); console.log(`渲染 ${fps}fps vs 60fps：x=.5 全程 max|Δu| = ${(d / A).toExponential(2)} A（步数 ${r.u.length}）`); }
}

console.log('\n=== 7b. 输入采样方式（指针 60Hz/120Hz/30Hz → 物理 240Hz）：x=0.3 处与"理想连续输入"相比 ===');
console.log('   列：峰值位移比 | 峰值速度比 | 峰值加速度比 | 藤形折角(最大二阶差分/理想) | 峰到达延迟');
for (const [eta, quant] of [[0, 0], [5e-4, 0], [0, A / 60], [5e-4, A / 60]]) {
  for (const D of [0.18, 0.10]) {
    const pointer = flicks([{ t0: 0.021, D, A }]);
    const x = 0.3, tEnd = 0.021 + D + x / c + 0.15;
    const ideal = measure({ gamma: 0.35, eta }, null, null, pointer, x, tEnd);
    const pI = peakIn(ideal.rec.t, ideal.rec.u, 0, tEnd);
    console.log(`-- eta=${eta} 指针量化=${quant ? '1/60 A(≈1px)' : '无'} D=${D}s   理想: 峰=${(pI.y / A).toFixed(3)}A vmax=${ideal.vmax.toFixed(3)} amax=${ideal.amax.toFixed(1)} 折角=${(ideal.jag / A).toExponential(2)}A`);
    for (const hz of [60, 120, 30]) for (const [label, lo] of [['零阶保持', { mode: 'zoh' }], ['线性插值', { mode: 'lin' }], ['零阶+低通15ms', { mode: 'zoh', lp: 0.015 }], ['线性+低通15ms', { mode: 'lin', lp: 0.015 }], ['线性+低通30ms', { mode: 'lin', lp: 0.030 }], ['线性+低通45ms', { mode: 'lin', lp: 0.045 }]]) {
      if (hz !== 60 && !['零阶保持', '线性插值', '线性+低通15ms'].includes(label)) continue;
      const m = measure({ gamma: 0.35, eta }, framesAt(hz, tEnd), Object.assign({ quant }, lo), pointer, x, tEnd);
      const p = peakIn(m.rec.t, m.rec.u, 0, tEnd);
      console.log(`   ${hz}Hz ${label.padEnd(12)} 位移×${(p.y / pI.y).toFixed(3)} | 速度×${(m.vmax / ideal.vmax).toFixed(2)} | 加速度×${(m.amax / ideal.amax).toFixed(2)} | 折角×${(m.jag / ideal.jag).toFixed(2)} | 延迟 ${((p.t - pI.t) * 1000).toFixed(1)}ms`);
    }
  }
}

console.log('\n=== 7c. 144Hz/90Hz 屏的画面抖动：每渲染帧波峰前进的距离是否均匀（不插值 vs 用累加器余量插值）===');
for (const fps of [144, 90, 60]) {
  const vn = new Vine({ gamma: 0 }); const pointer = flicks([{ t0: 0, D: 0.18, A }]);
  const prev = new Float64Array(vn.M + 1); const pos = [], posI = [];
  const peakPos = arr => { let bi = 1; for (let i = 1; i < arr.length - 1; i++) if (arr[i] > arr[bi]) bi = i; const y0 = arr[bi - 1], y1 = arr[bi], y2 = arr[bi + 1], den = y0 - 2 * y1 + y2; return (bi + (den ? 0.5 * (y0 - y2) / den : 0)) / (arr.length - 1); };
  gameLoop(vn, pointer, framesAt(fps, 0.6), { mode: 'lin' }, v => { }, (v, alpha, tf) => {
    if (tf > 0.25 && tf < 0.55) { pos.push(peakPos(v.u)); const mix = Float64Array.from(v.u, (u, i) => u + v.v[i] * v.dt * alpha); posI.push(peakPos(mix)); }
  });
  const inc = a => a.slice(1).map((p, i) => p - a[i]);
  const st = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; return { m, mn: Math.min(...a), mx: Math.max(...a) }; };
  const a = st(inc(pos)), b = st(inc(posI));
  console.log(`${fps}fps: 不插值 每帧前进 ${(a.mn * 100).toFixed(2)}%~${(a.mx * 100).toFixed(2)}%L (均值 ${(a.m * 100).toFixed(2)}%) | 外推插值后 ${(b.mn * 100).toFixed(2)}%~${(b.mx * 100).toFixed(2)}%L`);
}
module.exports = { gameLoop, framesAt, irregular };
