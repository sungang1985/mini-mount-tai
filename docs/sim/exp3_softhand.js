'use strict';
// 软手（手腕缓冲）边界的标定：反射系数、悬停是否下垂、出浪是否仍 1:1
const { Vine, hann, flicks, run, probe, peakIn, rms, maxAbsIn, f } = require('./vine');
const c = 1 / 0.6, T = 2 / c, A = 0.08;
function test(o, Din) {
  const vn = new Vine(Object.assign({ gamma: 0.35 }, o));
  const rec = { t: [], u: [], u0: [], h: [] };
  const hand = flicks([{ t0: 0, D: Din, A }]);
  run(vn, hand, 2.7, v => { rec.t.push(v.t); rec.u.push(v.at(0.3)); rec.u0.push(v.u[0]); rec.h.push(hand(v.t)); });
  const tin = Din / 2 + 1.7 / c, tout = Din / 2 + 2.3 / c;
  const pout0 = peakIn(rec.t, rec.u, Din / 2 + 0.3 / c - 0.1, Din / 2 + 0.3 / c + 0.1);
  const pin = peakIn(rec.t, rec.u, tin - 0.1, tin + 0.1), pout = peakIn(rec.t, rec.u, tout - 0.15, tout + 0.15);
  let trackErr = 0; for (let i = 0; i < rec.t.length; i++) if (rec.t[i] < 1.0) trackErr = Math.max(trackErr, Math.abs(rec.u0[i] - rec.h[i]));
  let tug = 0; for (let i = 0; i < rec.t.length; i++) if (rec.t[i] > 1.0) tug = Math.max(tug, Math.abs(rec.u0[i]));
  // 悬停
  const v2 = new Vine(Object.assign({ gamma: 0.35 }, o));
  let minU = 1e9, maxU = -1e9, tRec = 0;
  run(v2, t => A * Math.min(1, t / 0.1), 8, v => { if (v.t > 0.3) { if (v.u[0] < minU) minU = v.u[0]; if (v.u[0] > maxU) maxU = v.u[0]; if (Math.abs(v.u[0] - A) > 0.05 * A) tRec = v.t; } });
  return { refl: pout.y / pin.y / Math.exp(-0.35 * 0.6 / c), emit: pout0.y / A, trackErr: trackErr / A, tug: tug / A, minU: minU / A, maxU: maxU / A, tRec, end: v2.u[0] / A };
}
console.log('b      tauS  tauLP | 反射(D=.12) 反射(D=.18) 反射(D=.30) | 出浪峰@x=.3  抖动时手偏离指针  回波带偏手 | 悬停A: 最低  最高  进入±5%时刻  8s末');
for (const [b, tauS, tauLP] of [[0, 0.35, 0], [1 / 3, 0.35, 0], [1 / 3, 0.35, 0.5], [1 / 3, 0.35, 1.0], [1 / 3, 0.2, 0.5], [1 / 3, 0.2, 1.0], [0.4, 0.25, 0.8], [0.5, 0.25, 0.8], [0.5, 0.35, 1.0], [0.5, 0.15, 0], [0.6, 0.1, 0], [1, 0.35, 1.0]]) {
  const r = [0.12, 0.18, 0.30].map(Din => test({ handB: b, tauS, tauLP }, Din));
  const q = r[1];
  console.log(`${b.toFixed(2)}   ${tauS.toFixed(2)}  ${tauLP.toFixed(1)}  |  ${f(r[0].refl)}      ${f(r[1].refl)}      ${f(r[2].refl)}   |  ${q.emit.toFixed(3)}A      ${q.trackErr.toFixed(3)}A          ${q.tug.toFixed(3)}A   |      ${q.minU.toFixed(2)}  ${q.maxU.toFixed(2)}  ${q.tRec.toFixed(2)}s      ${q.end.toFixed(3)}A`);
}
