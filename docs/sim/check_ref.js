'use strict';
// 对拍：参考实现 vine_ref.js 与实验用的 vine.js 必须给出相同结果；并验证"同一串带时间戳的输入，结果与渲染帧率无关"。
const { Vine } = require('./vine');
const R = require('./vine_ref');
const hand = t => 0.5 * Math.sin(2 * Math.PI * 0.7 * t) * Math.min(1, t) + (t > 1.6 && t < 1.78 ? 0.3 * Math.sin(Math.PI * (t - 1.6) / 0.18) : 0);
let worst = 0;
for (const freeEnd of [false, true]) {
  const a = new Vine({ c: 1, gamma: 0.15, eta: 5e-4, handB: 0.4, tauS: 0.25, tauLP: 0.8, M: 96, dt: 1 / 120, far: freeEnd ? 'free' : 'fixed' });
  const b = R.createVine({ freeEnd });
  for (let s = 0; s < 120 * 6; s++) { const h = Math.max(-0.5, Math.min(0.5, hand((s + 1) / 120))); a.step(h); R.stepVine(b, h); for (let i = 0; i <= 96; i++) worst = Math.max(worst, Math.abs(a.u[i] - b.u[i])); }
}
console.log(`vine_ref 与 vine 的最大位移差: ${worst.toExponential(2)}  ${worst < 1e-12 ? '通过' : '不一致'}`);

// 同一串 60Hz 指针采样，分别按 30 / 60 / 144 帧"渲染"（每帧把已到的采样交给 advance）
function run(fps) {
  const v = R.createVine({ freeEnd: true }), input = R.createInput(), cr = R.createCreature(0.5, +1, 9, false);
  let next = 0, maxS = 0; const samples = []; for (let k = 1; k <= 60 * 5; k++) samples.push([k / 60, hand(k / 60)]);
  for (let f = 1; f <= fps * 5 + 1; f++) { const now = f / fps; while (next < samples.length && samples[next][0] <= now + 1e-9) R.pushPointer(input, ...samples[next++]); R.advance(v, input, vv => { R.updateCreature(cr, vv); maxS = Math.max(maxS, cr.S); }); }
  return { u: Array.from(v.u), maxS, wear: v.wear };
}
const r30 = run(30), r60 = run(60), r144 = run(144);
const diff = (p, q) => Math.max(...p.u.map((x, i) => Math.abs(x - q.u[i])));
console.log(`渲染 30 / 144 帧相对 60 帧的终态位移差: ${diff(r30, r60).toExponential(2)} / ${diff(r144, r60).toExponential(2)}；中点最大甩劲 ${r30.maxS.toFixed(4)} / ${r60.maxS.toFixed(4)} / ${r144.maxS.toFixed(4)}；耐久消耗 ${r60.wear.toFixed(2)}`);
