// 《小泰山：抖藤》物理核心。浏览器里是全局 VineSim，Node 里是模块。
// 与 docs/sim/vine.js 逐位一致（docs/sim/check_ref.js 负责对拍）。
// 单位：藤长 = 1；手的总行程 = 1 手幅（手的位置在 -0.5 .. +0.5）；时间 = 秒。节点 0 = 手，节点 M = 对端。
// 方程：u_tt = c²·u_xx − 2γ·u_t + η·u_xxt，半隐式欧拉，固定步长。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VineSim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function createVine(o = {}) {
    const M = o.M ?? 96, dt = o.dt ?? 1 / 120, c = o.c ?? 1.0, gamma = o.gamma ?? 0.15, eta = o.eta ?? 5e-4;
    // 稳定条件：(c·M·dt)² + (γ + 2η·M²)·dt < 1。每种藤按库朗数 c·M·dt ≈ 0.8 选 M 或 dt。
    return {
      M, dt, c, gamma, eta,
      freeEnd: !!o.freeEnd || !!o.absorb, // false = 对端系死（回波颠倒）；true = 对端是活的（回波原样）
      absorb: !!o.absorb,                 // 对端吸波（扎进叶丛），没有回波
      wrist: o.wrist ?? 0.4,              // 手腕缓冲：0 = 硬握；0.4 ≈ 吃掉一半回波
      k2: (c * M) ** 2, ev: eta * M * M,
      damp: Math.exp(-2 * gamma * dt),    // 只在建藤时算一次，步进里不调用超越函数
      u: new Float64Array(M + 1), vel: new Float64Array(M + 1), acc: new Float64Array(M + 1),
      t: 0, hPrev: 0, slope: 0, wear: 0,
    };
  }

  function stepVine(v, h) {             // 前进一个 dt；h = 这一步结束时手的目标位置（已限幅到 ±0.5）
    const { M, u, vel, acc, dt, k2, ev, damp } = v;
    const u0 = u[0], u1 = u[1], uM = u[M], uM1 = u[M - 1];
    for (let i = 1; i < M; i++)
      acc[i] = k2 * (u[i - 1] - 2 * u[i] + u[i + 1]) + ev * (vel[i - 1] - 2 * vel[i] + vel[i + 1]);
    acc[M] = v.freeEnd ? 2 * k2 * (u[M - 1] - u[M]) + 2 * ev * (vel[M - 1] - vel[M]) : 0;
    const last = v.freeEnd ? M : M - 1;
    for (let i = 1; i <= last; i++) { vel[i] = vel[i] * damp + acc[i] * dt; u[i] += vel[i] * dt; }
    if (v.absorb) { u[M] = uM - v.c * dt * M * (uM - uM1); vel[M] = (u[M] - uM) / dt; }  // 辐射边界：浪走出去不回来
    const b = v.wrist;
    if (b === 0) u[0] = h;
    else {                              // 来浪会把手带偏一点（吃掉一部分回波），静止时仍回到 h
      const s = u1 - u0;
      v.slope += (s - v.slope) * dt / 0.8;
      u[0] = u0 + (1 + b) * (h - v.hPrev) + b * (v.c * dt * M) * (s - v.slope) - (u0 - v.hPrev) * dt / 0.25;
    }
    vel[0] = (u[0] - u0) / dt;
    const speed = Math.abs(h - v.hPrev) / dt;     // 耐久：只有快于 1 手幅/秒的手部移动才磨损藤
    if (speed > 1) v.wear += (speed - 1) * dt;
    v.hPrev = h; v.t += dt;
  }

  // 输入：带时间戳的指针采样（秒，位置已限幅）。物理由采样驱动，与渲染帧率无关。
  function createInput() { return { q: [], tPrev: 0, hPrev: 0 }; }
  function pushPointer(input, tSec, pos) { input.q.push([tSec, Math.max(-0.5, Math.min(0.5, pos))]); }
  function advance(v, input, onStep) {  // 把物理推进到最新一个采样的时刻；采样之间线性插值
    while (input.q.length) {
      const [t1, h1] = input.q[0], t0 = input.tPrev, h0 = input.hPrev;
      while (v.t + v.dt <= t1 + 1e-12) {
        const tn = v.t + v.dt, w = t1 > t0 ? (tn - t0) / (t1 - t0) : 1;
        stepVine(v, h0 + (h1 - h0) * w);
        if (onStep) onStep(v);
      }
      input.tPrev = t1; input.hPrev = h1; input.q.shift();
    }
  }

  function at(v, x) { const f = x * v.M, i = Math.min(v.M - 1, Math.floor(f)), w = f - i; return v.u[i] * (1 - w) + v.u[i + 1] * w; }

  // 生物：side = +1 走在藤上（朝上甩开才算），-1 吊在藤下。每个物理步调用一次。
  // 敌人取体宽内五个点里最大的甩劲（好打）；朋友只取中心点（不易误伤）。
  const TAU = 0.25, BODY = [-0.025, -0.0125, 0, 0.0125, 0.025];
  function createCreature(x, side, grip, isFriend) { return { x, side, grip, isFriend, y: null, S: 0 }; }
  function updateCreature(cr, v, widen) {
    const k = 1 - Math.exp(-v.dt / TAU), w = widen || 1;
    const pts = cr.isFriend ? [0] : BODY;
    if (!cr.y) cr.y = pts.map(dx => at(v, Math.min(0.995, Math.max(0.005, cr.x + dx * w))));
    let S = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const u = at(v, Math.min(0.995, Math.max(0.005, cr.x + pts[j] * w)));
      cr.y[j] += (u - cr.y[j]) * k;                // 跟随点以 TAU 追脚下的藤
      const s = cr.side * (u - cr.y[j]);           // 带方向的甩劲
      if (s > S) S = s;
    }
    cr.S = S;
    return S > cr.grip;                            // true = 甩飞
  }

  return { createVine, stepVine, createInput, pushPointer, advance, at, createCreature, updateCreature, TAU };
});
