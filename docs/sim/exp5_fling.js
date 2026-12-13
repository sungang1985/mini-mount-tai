'use strict';
// 实验 5：甩飞判定比较——位移 / 速度 / 加速度 / "跟随者拉伸"（带通位移）/ 窗口峰峰值
const { Vine, hann, flicks, run, f, rng } = require('./vine');
const A = 0.08;
const TAUS = [0.08, 0.15, 0.25, 0.40];
const WINS = [0.20, 0.35];

// 在位置 xs[] 处同时计算全部判据的峰值
function metrics(vine, hand, tEnd, xs, t0 = 0, stepper = null) {
  const K = xs.length;
  const out = xs.map(() => ({ disp: 0, vel: 0, acc: 0, accDown: 0, fol: TAUS.map(() => 0), p2p: WINS.map(() => 0) }));
  const y = xs.map(() => TAUS.map(() => 0));
  const vPrev = xs.map(() => 0);
  const dt = vine.dt;
  const bufN = WINS.map(w => Math.round(w / dt));
  const bufs = xs.map(() => WINS.map((w, j) => new Float64Array(bufN[j])));
  let n = 0;
  const on = v => {
    for (let k = 0; k < K; k++) {
      const u = v.at(xs[k]), vel = v.vAt(xs[k]);
      const acc = (vel - vPrev[k]) / dt; vPrev[k] = vel;
      for (let j = 0; j < TAUS.length; j++) { y[k][j] += (u - y[k][j]) * (1 - Math.exp(-dt / TAUS[j])); }
      for (let j = 0; j < WINS.length; j++) bufs[k][j][n % bufN[j]] = u;
      if (v.t < t0) continue;
      const o = out[k];
      o.disp = Math.max(o.disp, Math.abs(u)); o.vel = Math.max(o.vel, Math.abs(vel)); o.acc = Math.max(o.acc, Math.abs(acc)); o.accDown = Math.max(o.accDown, -acc);
      for (let j = 0; j < TAUS.length; j++) o.fol[j] = Math.max(o.fol[j], Math.abs(u - y[k][j]));
      for (let j = 0; j < WINS.length; j++) { let lo = 1e9, hi = -1e9; const b = bufs[k][j]; for (let q = 0; q < b.length; q++) { if (b[q] < lo) lo = b[q]; if (b[q] > hi) hi = b[q]; } o.p2p[j] = Math.max(o.p2p[j], hi - lo); }
    }
    n++;
  };
  if (stepper) stepper(vine, hand, tEnd, on); else run(vine, hand, tEnd, on);
  return out;
}
const names = ['位移|u|', '速度|u_t|', '加速度|u_tt|'].concat(TAUS.map(t => `跟随拉伸τ=${t}`)).concat(WINS.map(w => `峰峰值W=${w}`));
const flat = o => [o.disp, o.vel, o.acc].concat(o.fol).concat(o.p2p);

const base = { gamma: 0.35, M: 96, dt: 1 / 240 };
const c = 1 / 0.6, T = 2 / c;
const single = (D, amp, x = 0.5, opts = base) => flat(metrics(new Vine(opts), flicks([{ t0: 0, D, A: amp }]), D + x / c + 0.25, [x])[0]);
const dbl = (D, amp, x = 0.5, opts = base) => { const t2 = (2 - 2 * x) / c; return flat(metrics(new Vine(opts), flicks([{ t0: 0, D, A: amp }, { t0: t2, D, A: -amp }]), t2 + D + x / c + 0.2, [x], t2 + x / c - 0.05)[0]); };

// 阈值：以"参考小抖"(D=0.18, 幅度 A) 单浪在 x=0.5 的读数 ×1.3 为各判据的阈值
const ref = single(0.18, A);
const thr = ref.map(v => v * 1.3);
console.log('=== 5a. 各判据的参考读数（单个小浪 A, D=0.18s, x=0.5, gamma=0.35）与阈值（=读数×1.3）===');
names.forEach((n, i) => console.log(`   ${n.padEnd(16)} 单浪读数=${ref[i].toExponential(3)}  阈值=${thr[i].toExponential(3)}  （位移类以 A 计：${(ref[i] / A).toFixed(3)}A）`));
console.log(`   注：加速度读数换算：若藤长 L=10m，则 ${(ref[2] * 10 / 9.81).toFixed(1)} g；速度 ${(ref[1] * 10).toFixed(1)} m/s`);

console.log('\n=== 5b. 抖得快慢的影响：读数/阈值（<1 不飞，>1 飞）。要求：单小浪恒 <1，双小浪相遇恒 >1，单大浪(2A) >1 ===');
const Ds = [0.06, 0.09, 0.12, 0.18, 0.25, 0.35, 0.50];
console.log('   手抖时长 D(s):        ' + Ds.map(d => d.toFixed(2).padStart(7)).join(''));
const tab = { s: Ds.map(D => single(D, A)), d: Ds.map(D => dbl(D, A)), b: Ds.map(D => single(D, 2 * A)), h: Ds.map(D => single(D, 0.5 * A)) };
names.forEach((n, i) => {
  console.log(`-- ${n}`);
  console.log('   单小浪(A)       : ' + tab.s.map(r => (r[i] / thr[i]).toFixed(2).padStart(7)).join(''));
  console.log('   双小浪相遇(A+A) : ' + tab.d.map(r => (r[i] / thr[i]).toFixed(2).padStart(7)).join(''));
  console.log('   单大浪(2A)      : ' + tab.b.map(r => (r[i] / thr[i]).toFixed(2).padStart(7)).join(''));
  console.log('   半幅小抖(0.5A)  : ' + tab.h.map(r => (r[i] / thr[i]).toFixed(2).padStart(7)).join(''));
  const okS = Ds.map((D, k) => tab.s[k][i] / thr[i] < 1), okD = Ds.map((D, k) => tab.d[k][i] / thr[i] > 1);
  const rangeOK = Ds.filter((D, k) => okS[k] && okD[k]);
  console.log(`   → 同时满足"单不飞、双飞"的 D 范围: ${rangeOK.length ? rangeOK[0] + '–' + rangeOK[rangeOK.length - 1] + 's' : '无'}；单小浪读数随 D 的最大/最小 = ${(Math.max(...tab.s.map(r => r[i])) / Math.min(...tab.s.map(r => r[i]))).toFixed(1)}×`);
});

console.log('\n=== 5c. 滥用测试（x=0.3 处读数/阈值）：小幅高频抖、慢抬、快抬并悬停 ===');
const abuse = [
  ['10Hz 小幅正弦 0.25A 持续1s', t => (t < 1 ? 0.25 * A * Math.sin(2 * Math.PI * 10 * t) : 0), 1.6],
  ['6Hz 正弦 0.4A 持续1s', t => (t < 1 ? 0.4 * A * Math.sin(2 * Math.PI * 6 * t) : 0), 1.6],
  ['15Hz 极小抖 0.15A 持续1s', t => (t < 1 ? 0.15 * A * Math.sin(2 * Math.PI * 15 * t) : 0), 1.6],
  ['慢抬到 2A（1.0s）后悬停', t => 2 * A * Math.min(1, t / 1.0), 3.0],
  ['慢抬到 2A（0.5s）后悬停', t => 2 * A * Math.min(1, t / 0.5), 3.0],
  ['快抬到 A（0.06s）后悬停', t => A * Math.min(1, t / 0.06), 2.0],
  ['共振：10Hz 0.25A 持续3s', t => (t < 3 ? 0.25 * A * Math.sin(2 * Math.PI * 10 * t) : 0), 3.5],
  ['共振：1/T 正弦 0.25A 持续5s（踩准基频）', t => (t < 5 ? 0.25 * A * Math.sin(2 * Math.PI * t / T) : 0), 5.5],
];
console.log('   场景'.padEnd(34) + names.map(n => n.replace('跟随拉伸', '跟随').replace('峰峰值', 'P2P').padStart(11)).join(''));
for (const [label, fn, tEnd] of abuse) {
  const m = flat(metrics(new Vine(base), fn, tEnd, [0.3])[0]);
  console.log('   ' + label.padEnd(30) + m.map((v, i) => (v / thr[i]).toFixed(2).padStart(11)).join(''));
}

console.log('\n=== 5d. 位置依赖：单小浪(A, D=0.18) 沿藤各处 读数/阈值（固定端 & 自由端）===');
for (const far of ['fixed', 'free']) {
  const xs = [0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.93, 0.97, 1.0];
  const ms = metrics(new Vine(Object.assign({}, base, { far })), flicks([{ t0: 0, D: 0.18, A }]), 1.35, xs).map(flat);
  console.log(`-- 对端=${far}    x: ` + xs.map(x => x.toFixed(2).padStart(6)).join(''));
  for (const i of [0, 1, 2, 5, 6, 8]) console.log(`   ${names[i].padEnd(16)}` + ms.map(m => (m[i] / thr[i]).toFixed(2).padStart(6)).join(''));
}

console.log('\n=== 5e. 对质点数 M 与输入帧率的敏感度（单小浪 & 双小浪相遇；D=0.18 与 D=0.10；x=0.5）===');
// 帧驱动：手每帧采样一次，子步内线性插值
function frameStepper(fps, mode = 'lin') {
  return (vine, hand, tEnd, on) => {
    const dt = vine.dt; let acc = 0, hPrev = 0, tFrame = 0;
    const fdt = 1 / fps;
    while (tFrame < tEnd) {
      tFrame += fdt; acc += fdt;
      const H = hand(tFrame); const n = Math.floor(acc / dt + 1e-9); acc -= n * dt;
      for (let s = 1; s <= n; s++) { vine.step(mode === 'lin' ? hPrev + (H - hPrev) * s / n : H); on(vine); }
      hPrev = H;
    }
  };
}
function sweep(D) {
  const rows = [];
  for (const M of [48, 64, 96, 128]) for (const fps of [30, 60, 120, 144, 0]) {
    const opts = { gamma: 0.35, M, dt: 1 / 240 };
    const st = fps ? frameStepper(fps) : null;
    const x = 0.5, t2 = (2 - 2 * x) / c;
    const s = flat(metrics(new Vine(opts), flicks([{ t0: 0.0131, D, A }]), D + x / c + 0.3, [x], 0, st)[0]);
    const d = flat(metrics(new Vine(opts), flicks([{ t0: 0.0131, D, A }, { t0: 0.0131 + t2, D, A: -A }]), t2 + D + x / c + 0.25, [x], t2 + x / c - 0.05, st)[0]);
    rows.push({ M, fps, s, d });
  }
  return rows;
}
for (const D of [0.18, 0.10]) {
  const rows = sweep(D);
  console.log(`-- D=${D}s：各判据在 20 种 (M × 帧率) 组合下的离散度 = (max-min)/mean`);
  names.forEach((n, i) => {
    const sv = rows.map(r => r.s[i]), dv = rows.map(r => r.d[i]);
    const sp = a => ((Math.max(...a) - Math.min(...a)) / (a.reduce((p, q) => p + q, 0) / a.length) * 100).toFixed(1);
    // 只看帧率（M=96）与只看 M（理想输入）
    const fpsOnly = rows.filter(r => r.M === 96).map(r => r.s[i]), mOnly = rows.filter(r => r.fps === 0).map(r => r.s[i]);
    console.log(`   ${n.padEnd(16)} 单浪离散 ${sp(sv).padStart(5)}%  双浪离散 ${sp(dv).padStart(5)}%  | 仅帧率(M=96) ${sp(fpsOnly).padStart(5)}%  仅M(理想输入) ${sp(mOnly).padStart(5)}%  | 双/单 最小=${Math.min(...rows.map(r => r.d[i] / r.s[i])).toFixed(2)} 最大=${Math.max(...rows.map(r => r.d[i] / r.s[i])).toFixed(2)}`);
  });
}
module.exports = { metrics, frameStepper, TAUS, WINS, names, flat };
