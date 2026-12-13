'use strict';
// 《小泰山：抖藤》基准藤的定标脚本。策划案正文里的数字以本脚本的输出为准。
// 单位：藤长 = 1；手的总行程 = 1 手幅 H（手的位置在 -0.5 .. +0.5 之间）；时间 = 秒。
// 甩劲 S：生物的跟随点以 TAU 秒的时间常数追脚下的藤，S+ = 藤把它朝上甩开的距离，S- = 朝下。
const { Vine } = require('./vine');

const TAU = 0.25;
const P = Object.assign({ c: 1.0, gamma: 0.15, eta: 5e-4, handB: 0.4, tauS: 0.25, tauLP: 0.8, M: 96, dt: 1 / 120 },
  JSON.parse(process.env.VINE || '{}'));
const T = 2 / P.c;
const XS = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.97];
const MID = XS.filter(x => x >= 0.1 && x <= 0.8);
const f2 = x => (x >= 0 ? ' ' : '') + x.toFixed(2);
const rng = (a, k) => `${Math.min(...a).toFixed(2)}–${Math.max(...a).toFixed(2)}` + (k ? '' : '');
const mk = (o = {}) => new Vine({ ...P, ...o });

// ---- 手势：关键帧 + 余弦缓动 ----
function keys(list) {            // list = [[t, h], ...]
  return t => {
    if (t <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) {
      if (t <= list[i][0]) {
        const [t0, h0] = list[i - 1], [t1, h1] = list[i];
        const s = (t - t0) / (t1 - t0);
        return h0 + (h1 - h0) * 0.5 * (1 - Math.cos(Math.PI * s));
      }
    }
    return list[list.length - 1][1];
  };
}
const sum = (...fs) => t => fs.reduce((a, g) => a + g(t), 0);
const pulse = (t0, D, A, base = 0) => keys([[t0, base], [t0 + D / 2, base + A], [t0 + D, base]]);   // 上去马上回来
const pulseRel = (t0, D, A) => keys([[t0, 0], [t0 + D / 2, A], [t0 + D, 0]]);                       // 用于叠加

// ---- 运行并记录各处的 S+ / S- ----
function scan(vn, hand, tEnd, xs = XS, opt = {}) {
  const n = xs.length, y = new Float64Array(n), sp = new Float64Array(n), sn = new Float64Array(n), um = new Float64Array(n);
  const k = 1 - Math.exp(-vn.dt / TAU);
  const t0 = opt.from ?? 0;
  let eMax = 0, over = 0;
  const steps = Math.round(tEnd / vn.dt);
  for (let s = 0; s < steps; s++) {
    vn.step(hand(vn.t + vn.dt));
    for (let j = 0; j < n; j++) {
      const u = vn.at(xs[j]); y[j] += (u - y[j]) * k;
      if (vn.t >= t0) { const d = u - y[j]; if (d > sp[j]) sp[j] = d; if (-d > sn[j]) sn[j] = -d; if (Math.abs(u) > um[j]) um[j] = Math.abs(u); }
    }
    if (opt.E1) { const e = vn.energy() / opt.E1; if (e > eMax) eMax = e; if (e > opt.kSafe) over += (e - opt.kSafe) * vn.dt; if (opt.trace) opt.trace(vn.t, e, over); }
  }
  return { sp: Array.from(sp), sn: Array.from(sn), um: Array.from(um), eMax, over };
}
const pick = (arr, xs, sel) => arr.filter((_, j) => sel.includes(xs[j]));
const row = (label, r, xs = XS) => console.log(`  ${label.padEnd(34)} S+ ${rng(pick(r.sp, xs, MID))} (全藤 ${rng(r.sp)})   S- ${rng(pick(r.sn, xs, MID))} (全藤 ${rng(r.sn)})`);

console.log(`参数: c=${P.c} γ=${P.gamma} η=${P.eta} 手腕=${P.handB} M=${P.M} dt=1/${Math.round(1 / P.dt)}  往返 T=${T}s  库朗数=${(P.c * P.dt * P.M).toFixed(2)}  γT=${(P.gamma * T).toFixed(2)}`);
console.log('中段 = 10%–80%；全藤 = 5%–97%。行程 ±0.5，满幅大甩 = 从底甩到顶再回底（浪高 1），中位小抖 = 从中位到顶再回中位（浪高 0.5）。');

// ---- 0. 数值精度：满幅大甩三个往返后的峰值（无阻尼、硬握）----
{
  const vn = new Vine({ ...P, gamma: 0, eta: 0, handB: 0 });
  let p1 = 0, p3 = 0, t3 = 0;
  const h = pulse(0, 0.18, 1);
  const steps = Math.round((0.09 + 0.5 + 6 * 1 / P.c + 0.4) / vn.dt);
  for (let s = 0; s < steps; s++) { vn.step(h(vn.t + vn.dt)); const u = Math.abs(vn.at(0.5)); if (vn.t < 0.9 / P.c && u > p1) p1 = u; if (vn.t > 0.09 + 6.3 / P.c && u > p3) { p3 = u; t3 = vn.t; } }
  console.log(`\n[0] 数值色散: 0.18 秒的浪，首过中点峰值 ${p1.toFixed(3)}，三个往返后 ${p3.toFixed(3)}（到达时刻误差 ${((t3 - (0.09 + 6.5 / P.c)) * 1000).toFixed(0)} ms）`);
}

// ---- 1. 单个手势能打出的最大 S ----
const SINK = 1.0; // 蓄力下沉用时
const G = {
  '中位小抖 0→+.5→0 (0.18s)': pulse(0.2, 0.18, 0.5),
  '中位小抖 慢 (0.35s)': pulse(0.2, 0.35, 0.5),
  '中位抬起停住 0→+.5 停0.5s 回中': keys([[0.2, 0], [0.29, 0.5], [0.79, 0.5], [0.88, 0]]),
  '中位下-上一个来回 (0.36s)': keys([[0.2, 0], [0.29, -0.5], [0.47, 0.5], [0.56, 0]]),
  '下沉蓄力 0→-.5 用时1.0s': keys([[0.2, 0], [0.2 + SINK, -0.5]]),
  '下沉蓄力 0→-.5 用时0.5s': keys([[0.2, 0], [0.7, -0.5]]),
  '满幅大甩 -.5→+.5→-.5 (0.18s)': keys([[0.2, 0], [0.2 + SINK, -0.5], [1.6, -0.5], [1.69, 0.5], [1.78, -0.5]]),
  '满幅大甩 慢 (0.35s)': keys([[0.2, 0], [0.2 + SINK, -0.5], [1.6, -0.5], [1.775, 0.5], [1.95, -0.5]]),
  '满幅大甩 快 (0.10s)': keys([[0.2, 0], [0.2 + SINK, -0.5], [1.6, -0.5], [1.65, 0.5], [1.70, -0.5]]),
  '满幅甩到顶停住 -.5→+.5': keys([[0.2, 0], [0.2 + SINK, -0.5], [1.6, -0.5], [1.69, 0.5]]),
  '满幅甩到顶 停0.5s 再砸回底': keys([[0.2, 0], [0.2 + SINK, -0.5], [1.6, -0.5], [1.69, 0.5], [2.19, 0.5], [2.28, -0.5]]),
  '抬指回中 +.5→0 用时1.2s': keys([[0, 0.5], [0.01, 0.5], [1.21, 0]]),
  '抬指回中 +.5→0 用时0.35s': keys([[0, 0.5], [0.01, 0.5], [0.36, 0]]),
};
for (const far of ['free', 'fixed']) {
  console.log(`\n[1] 单个手势的 S（对端=${far === 'free' ? '自由' : '固定'}）`);
  for (const [name, h] of Object.entries(G)) {
    const vn = mk({ far });
    if (name.startsWith('抬指')) { // 手先静止在 +0.5（藤已静）
      vn.handB = 0; for (let i = 0; i <= vn.M; i++) vn.u[i] = far === 'free' ? 0.5 : 0.5 * (1 - i / vn.M); vn.hPrev = 0.5; vn.handB = P.handB;
    }
    const from = name.includes('满幅') ? 1.5 : 0;     // 满幅类只统计甩的那一下（不含蓄力下沉）
    row(name, scan(vn, h, 7, XS, { from }));
  }
}

// ---- 2. 回波单独的 S（满幅大甩之后，只统计回波经过的时段）----
console.log('\n[2] 满幅大甩（朝上，0.18s）的各段 S');
for (const far of ['free', 'fixed']) {
  const xs = XS, vnA = mk({ far }), vnB = mk({ far });
  const h = G['满幅大甩 -.5→+.5→-.5 (0.18s)'];
  // 出浪到达 x 的时刻 ≈ 1.69 + x/c；回波到达 ≈ 1.69 + (2-x)/c
  const out = [], echoP = [], echoN = [];
  for (const x of xs) {
    const vn = mk({ far }); const k = 1 - Math.exp(-vn.dt / TAU); let y = 0, a = 0, b = 0, cc = 0;
    const tEcho = 1.69 + (2 - x) / P.c - 0.25;
    const steps = Math.round((1.69 + 2 / P.c + 0.6) / vn.dt);
    for (let s = 0; s < steps; s++) { vn.step(h(vn.t + vn.dt)); const u = vn.at(x); y += (u - y) * k; const d = u - y; if (vn.t > 1.5 && vn.t < tEcho && d > a) a = d; if (vn.t >= tEcho) { if (d > b) b = d; if (-d > cc) cc = -d; } }
    out.push(a); echoP.push(b); echoN.push(cc);
  }
  console.log(`  ${far === 'free' ? '自由端' : '固定端'} x=${xs.join('/')}`);
  console.log(`    出浪 S+ : ${out.map(f2).join(' ')}`);
  console.log(`    回波 S+ : ${echoP.map(f2).join(' ')}`);
  console.log(`    回波 S- : ${echoN.map(f2).join(' ')}`);
}

// ---- 3. 叠浪：两下满幅大甩在目标处相遇 ----
function meet(far, xstar, delta, D1 = 0.18, D2 = 0.18, dirs = [1, 1]) {
  // 第一下峰值在 t1p，第二下峰值在 t1p + (2-2x*)/c + delta
  const t1 = 1.6, t1p = t1 + D1 / 2, t2p = t1p + (2 - 2 * xstar) / P.c + delta, t2 = t2p - D2 / 2;
  const base = dirs[0] > 0 ? -0.5 : 0.5;
  // 两下之间手要回到起点：第一下之后回 base；若第二下方向相反，则在两下之间慢慢移到另一头
  let kf;
  if (dirs[0] === dirs[1]) kf = [[0.2, 0], [1.2, base], [t1, base], [t1p, base + dirs[0]], [t1 + D1, base], [t2, base], [t2p, base + dirs[1]], [t2 + D2, base]];
  else kf = [[0.2, 0], [1.2, base], [t1, base], [t1p, base + dirs[0]], [t1 + D1, base], [t1 + D1 + 0.02, base], [t2, base], [t2p, base + dirs[1] * 0], [t2 + D2, base]];
  const h = keys(kf);
  const xs = []; for (let x = 0.05; x <= 0.9501; x += 0.0125) xs.push(+x.toFixed(4));
  const r = scan(mk({ far }), h, t2 + D2 + 2.4 / P.c, xs, { from: 1.5 });
  const side = dirs[1] > 0 ? r.sp : r.sn, other = dirs[1] > 0 ? r.sn : r.sp;
  const at = x => side[xs.findIndex(v => Math.abs(v - x) < 1e-6)];
  const body = Math.max(...xs.map((x, j) => Math.abs(x - xstar) <= 0.0251 ? side[j] : 0));
  const away = Math.max(...xs.map((x, j) => Math.abs(x - xstar) > 0.10 ? side[j] : 0));
  return { center: at(+xstar.toFixed(4)), body, away, otherMax: Math.max(...other), sameMaxAll: Math.max(...side) };
}
console.log('\n[3] 叠浪（自由端，朝上+朝上；判定取目标体宽 5% 内的最大 S+）');
for (const xs of [0.3, 0.5, 0.7]) {
  const cells = [0, 0.05, -0.05, 0.065, 0.08, -0.08, 0.1].map(d => { const m = meet('free', xs, d); return `${d === 0 ? '准时' : (d > 0 ? '晚' : '早') + Math.abs(d * 1000) + 'ms'}: 中心${m.center.toFixed(2)} 体宽${m.body.toFixed(2)}`; });
  const m0 = meet('free', xs, 0);
  console.log(`  目标 ${xs * 100}%  ${cells.join(' | ')}  ‖ 目标 10% 以外同侧最大 ${m0.away.toFixed(2)}，藤下侧全程最大 ${m0.otherMax.toFixed(2)}`);
}
console.log('    抖的快慢（目标 50%，准时 / 晚 65ms，体宽判定）:');
for (const [D1, D2] of [[0.12, 0.12], [0.18, 0.18], [0.25, 0.25], [0.35, 0.35], [0.12, 0.30], [0.10, 0.10]]) {
  const a = meet('free', 0.5, 0, D1, D2), b = meet('free', 0.5, 0.065, D1, D2);
  console.log(`      ${D1}s + ${D2}s : ${a.body.toFixed(2)} / ${b.body.toFixed(2)}`);
}
console.log('[3b] 固定端：朝上+朝上（同配方）在目标处的 S+，以及正确做法 朝下+朝上');
for (const xs of [0.3, 0.5, 0.7]) {
  const wrong = meet('fixed', xs, 0, 0.18, 0.18, [1, 1]);
  // 朝下 + 朝上：第一下从顶甩到底再回顶，第二下从底甩到顶：手要在两下之间从顶慢移到底，单独构造
  const t1 = 1.6, D = 0.18, t2p = t1 + D / 2 + (2 - 2 * xs) / P.c, t2 = t2p - D / 2;
  const h = keys([[0.2, 0], [1.2, 0.5], [t1, 0.5], [t1 + D / 2, -0.5], [t1 + D, 0.5], [t1 + D + 0.01, 0.5], [Math.max(t1 + D + 0.02, t2 - 0.01), 0.5], [t2, 0.5]]);
  // 上面让手停在顶；第二下朝上需要从底出发 → 改为：第一下之后直接停在底（朝下甩到底并停住 = 朝下的台阶），第二下从底甩到顶再回底
  const h2 = keys([[0.2, 0], [1.2, 0.5], [t1, 0.5], [t1 + D / 2, -0.5], [t2, -0.5], [t2p, 0.5], [t2 + D, -0.5]]);
  const grid = []; for (let x = 0.05; x <= 0.9501; x += 0.0125) grid.push(+x.toFixed(4));
  const r = scan(mk({ far: 'fixed' }), h2, t2 + D + 2.4, grid, { from: 1.5 });
  const body = Math.max(...grid.map((x, j) => Math.abs(x - xs) <= 0.0251 ? r.sp[j] : 0));
  console.log(`  目标 ${xs * 100}%  上+上: 体宽内 S+ ${wrong.body.toFixed(2)}（消浪）  下(停住)+上: 体宽内 S+ ${body.toFixed(2)}，藤下侧全程最大 S- ${Math.max(...r.sn).toFixed(2)}`);
}

// ---- 4. 摇：固定端，每个往返摇两下（周期 = 单程时间），波节在中点 ----
console.log('\n[4] 摇（固定端，周期 = 单程时间，中点成波节）');
for (const amp of [0.5, 0.35, 0.25]) {
  const per = T / 2, ramp = t => Math.min(1, 0.4 + 0.2 * Math.floor(t / per));
  const h = t => t < 8 * per ? ramp(t) * amp * Math.sin(2 * Math.PI * t / per) : 0;
  const xs = [0.15, 0.25, 0.35, 0.475, 0.4875, 0.5, 0.5125, 0.525, 0.65, 0.75, 0.85];
  const r = scan(mk({ far: 'fixed' }), h, 8 * per, xs);
  const node = Math.max(...[3, 4, 5, 6, 7].map(j => Math.max(r.sp[j], r.sn[j])));
  // 波腹首次超过某阈值的时间
  let tHit = null; { const vn = mk({ far: 'fixed' }); const k = 1 - Math.exp(-vn.dt / TAU); let y = 0; for (let s = 0; s < Math.round(8 * per / vn.dt); s++) { vn.step(h(vn.t + vn.dt)); const u = vn.at(0.25); y += (u - y) * k; if (tHit === null && Math.abs(u - y) > 0.55) tHit = vn.t; } }
  console.log(`  手 ±${amp}: 波腹(25%/75%) S+ ${f2(r.sp[1])}/${f2(r.sp[9])} S- ${f2(r.sn[1])}/${f2(r.sn[9])}  波节±2.5%内最大 ${node.toFixed(2)}  波腹首次超过 0.55 的时刻 ${tHit === null ? '—' : tHit.toFixed(2) + 's'}`);
}
console.log('    节拍偏差（手 ±0.5）: ' + [0.9, 0.95, 0.97, 1, 1.03, 1.05, 1.1].map(kp => { const per = T / 2 * kp; const h = t => t < 8 * per ? Math.min(1, 0.4 + 0.2 * Math.floor(t / per)) * 0.5 * Math.sin(2 * Math.PI * t / per) : 0; const r = scan(mk({ far: 'fixed' }), h, 8 * per, [0.25, 0.5]); return `×${kp}: 波腹${Math.max(r.sp[0], r.sn[0]).toFixed(2)} 波节${Math.max(r.sp[1], r.sn[1]).toFixed(2)}`; }).join(' | '));

// ---- 5. 泵：固定端，每次回波到手再朝上满幅甩一下 ----
console.log('\n[5] 泵（固定端，每个往返朝上满幅甩一下）');
{
  const kf = [[0.2, 0], [1.2, -0.5]]; for (let k = 0; k < 5; k++) { const t = 1.6 + k * T; kf.push([t, -0.5], [t + 0.09, 0.5], [t + 0.18, -0.5]); }
  const h = keys(kf);
  for (const x of [0.3, 0.6, 0.9]) {
    const vn = mk({ far: 'fixed' }); const kk = 1 - Math.exp(-vn.dt / TAU); let y = 0; const sp = [0, 0, 0, 0, 0], sn = [0, 0, 0, 0, 0];
    for (let s = 0; s < Math.round((1.6 + 5 * T) / vn.dt); s++) { vn.step(h(vn.t + vn.dt)); const u = vn.at(x); y += (u - y) * kk; const i = Math.floor((vn.t - 1.6) / T); if (i >= 0 && i < 5) { if (u - y > sp[i]) sp[i] = u - y; if (y - u > sn[i]) sn[i] = y - u; } }
    console.log(`  x=${x}: 各轮 S+ ${sp.map(f2).join(' ')}   S- ${sn.map(f2).join(' ')}`);
  }
}

// ---- 6. 藤的耐久：按手的"快速行程"计磨损 ----
// 磨损 = ∫ max(0, |手速| − V0) dt（单位：手幅）。慢慢移动不磨损；一下满幅大甩约 1.8，一下中位小抖约 0.8。
const V0 = 1.0, BUDGET = Number(process.env.BUDGET || 36);
function wearOf(h, tEnd, dt = 1 / 240) { let w = 0, prev = h(0); const marks = []; for (let t = dt; t <= tEnd; t += dt) { const cur = h(t), v = Math.abs(cur - prev) / dt; if (v > V0) w += (v - V0) * dt; prev = cur; } return w; }
const whipTrain = (period, n) => keys([[0.2, 0], [1.2, -0.5], ...Array.from({ length: n }, (_, k) => [[1.6 + period * k, -0.5], [1.69 + period * k, 0.5], [1.78 + period * k, -0.5]]).flat()]);
const rock = (amp, per = T / 2) => t => Math.min(1, 0.4 + 0.2 * Math.floor(t / per)) * amp * Math.sin(2 * Math.PI * t / per);
console.log(`\n[6] 耐久（每根藤的额度 ${BUDGET} 手幅；慢于 ${V0} 手幅/秒的移动不计）`);
for (const [name, h, dur] of [
  ['一下中位小抖', pulse(0.2, 0.18, 0.5), 1], ['一下满幅大甩（含蓄力下沉 1 秒）', whipTrain(9, 1), 3], ['叠浪一次（两下满幅）', whipTrain(1.0, 2), 4],
  ['泵四下', whipTrain(T, 4), 1.6 + 4 * T], ['摇 ±0.5，每秒', rock(0.5), null], ['摇 ±0.25，每秒', rock(0.25), null],
  ['盲打：每 0.8 秒满幅大甩，每秒', whipTrain(0.8, 40), null], ['狂抖 2.5Hz ±0.5，每秒', t => 0.5 * Math.sin(2 * Math.PI * 2.5 * t), null], ['碎抖 8Hz ±0.1，每秒', t => 0.1 * Math.sin(2 * Math.PI * 8 * t), null]]) {
  if (dur) console.log(`  ${name.padEnd(28)} 磨损 ${wearOf(h, dur).toFixed(2)}`);
  else { const w = (wearOf(h, 22) - wearOf(h, 12)) / 10; console.log(`  ${name.padEnd(28)} 磨损 ${w.toFixed(2)}/秒 → 从满额度到断藤约 ${(BUDGET / w).toFixed(0)} 秒`); }
}

// ---- 7. 盲打机器人对走动的敌人：甩得掉吗、花多少耐久 ----
function bot(far, h, grip, x0, speed, tStart, tMax, side = 1) {
  const vn = mk({ far }); const k = 1 - Math.exp(-vn.dt / TAU); const ys = [0, 0, 0, 0, 0]; let wear = 0, x = x0, prev = h(0);
  for (let s = 0; s < Math.round(tMax / vn.dt); s++) {
    const cur = h(vn.t + vn.dt), v = Math.abs(cur - prev) / vn.dt; prev = cur; if (vn.t >= tStart && v > V0) wear += (v - V0) * vn.dt;
    vn.step(cur);
    if (vn.t >= tStart) x = Math.max(0.03, x0 - speed * (vn.t - tStart));
    let sB = -9; [-0.025, -0.0125, 0, 0.0125, 0.025].forEach((dx, j) => { const u = vn.at(Math.min(0.99, Math.max(0.005, x + dx))); ys[j] += (u - ys[j]) * k; sB = Math.max(sB, side * (u - ys[j])); });
    if (vn.t < tStart) continue;
    if (wear >= BUDGET) return { res: '断藤', t: vn.t - tStart, x, wear };
    if (sB > grip) return { res: '甩飞', t: vn.t - tStart, x, wear };
    if (x <= 0.031) return { res: '到手边', t: vn.t - tStart, x, wear };
  }
  return { res: '超时', t: tMax - tStart, x, wear };
}
const GORILLA = 1.05, LION = 1.10, LEOPARD = 0.55;
console.log(`\n[7] 盲打机器人（敌人从 85% 处落藤，体宽判定；括号内为花掉的耐久）`);
const BOTS = {
  'A  每0.8秒朝上满幅甩（自由端）': ['free', whipTrain(0.8, 60)],
  'A2 每1.2秒朝上满幅甩（自由端）': ['free', whipTrain(1.2, 40)],
  'A3 每0.8秒朝上满幅甩（固定端）': ['fixed', whipTrain(0.8, 60)],
  'B  每个往返朝上满幅甩（固定端）': ['fixed', whipTrain(T, 25)],
  'B2 每个往返朝上满幅甩（自由端）': ['free', whipTrain(T, 25)],
  'C  一直摇 ±0.5（固定端）': ['fixed', rock(0.5)],
  'C2 一直摇 ±0.3（固定端）': ['fixed', rock(0.3)],
  'D  狂抖 2.5Hz ±0.5（固定端）': ['fixed', t => 0.5 * Math.sin(2 * Math.PI * 2.5 * t)],
  'D2 狂抖 2.5Hz ±0.5（自由端）': ['free', t => 0.5 * Math.sin(2 * Math.PI * 2.5 * t)],
  'E  每4.5秒朝上满幅甩（自由端）': ['free', whipTrain(4.5, 12)],
  'F  每4.5秒中位小抖（自由端）': ['free', keys([[0, 0], ...Array.from({ length: 12 }, (_, k) => [[1.6 + 4.5 * k, 0], [1.69 + 4.5 * k, 0.5], [1.78 + 4.5 * k, 0]]).flat()])],
};
for (const [name, [far, h]] of Object.entries(BOTS)) {
  const cell = (g, sp) => { const r = bot(far, h, g, 0.85, sp, 1.6, 45); return `${r.res}@${r.t.toFixed(1)}s x=${r.x.toFixed(2)}(${r.wear.toFixed(0)})`; };
  console.log(`  ${name.padEnd(24)} 大猩猩${GORILLA}/0.05: ${cell(GORILLA, 0.05).padEnd(24)} 母狮${LION}/0.07: ${cell(LION, 0.07).padEnd(24)} 豹${LEOPARD}/0.12: ${cell(LEOPARD, 0.12)}`);
}

// ---- 8. 汇总：任何单个手势在 90% 藤长以内能打出的最大 S+ / S- ----
console.log('\n[8] 单个手势的上限（5%–90% 处取最大；满幅类只统计甩的那一下）');
for (const far of ['free', 'fixed']) {
  const xs = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9];
  let bestP = ['', 0], bestN = ['', 0], bestC = ['', 0], bestCn = ['', 0];
  for (const [name, h] of Object.entries(G)) {
    if (name.startsWith('抬指')) continue;
    const r = scan(mk({ far }), h, 7, xs, { from: name.includes('满幅') ? 1.5 : 0 });
    const p = Math.max(...r.sp), n = Math.max(...r.sn);
    if (p > bestP[1]) bestP = [name, p]; if (n > bestN[1]) bestN = [name, n];
    if (name.startsWith('中位') || name.startsWith('下沉')) { if (p > bestC[1]) bestC = [name, p]; if (n > bestCn[1]) bestCn = [name, n]; }
  }
  console.log(`  ${far === 'free' ? '自由端' : '固定端'}: 最大 S+ ${bestP[1].toFixed(2)}（${bestP[0]}）  最大 S- ${bestN[1].toFixed(2)}（${bestN[0]}）`);
  console.log(`         只用中位手势: 最大 S+ ${bestC[1].toFixed(2)}（${bestC[0]}）  最大 S- ${bestCn[1].toFixed(2)}（${bestCn[0]}）`);
}

{
  const xs = [0.3, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95];
  for (const far of ['free', 'fixed']) {
    const r = scan(mk({ far }), G['满幅甩到顶停住 -.5→+.5'], 7, xs, { from: 1.5 });
    const r2 = scan(mk({ far }), G['满幅大甩 慢 (0.35s)'], 7, xs, { from: 1.5 });
    console.log(`  [8b] ${far === 'free' ? '自由端' : '固定端'} x=${xs.join('/')}  甩到顶停住 S+: ${r.sp.map(f2).join(' ')}   慢大甩 S+: ${r2.sp.map(f2).join(' ')}  慢大甩 S-: ${r2.sn.map(f2).join(' ')}`);
  }
}

// ---- 9. 残波：一下满幅大甩之后藤多久静下来 ----
{
  const vn = mk({ far: 'fixed' }), h = G['满幅大甩 -.5→+.5→-.5 (0.18s)']; let t25 = 0, t10 = 0;
  for (let s = 0; s < Math.round(16 / vn.dt); s++) { vn.step(h(vn.t + vn.dt)); if (vn.t < 1.8) continue; let m = 0; for (let i = 1; i < vn.M; i++) m = Math.max(m, Math.abs(vn.u[i] - (-0.5) * (1 - i / vn.M))); if (m > 0.25) t25 = vn.t; if (m > 0.10) t10 = vn.t; }
  console.log(`\n[9] 残波：满幅大甩后，全藤偏离降到 25% 以下用时 ${(t25 - 1.69).toFixed(1)}s，降到 10% 以下用时 ${(t10 - 1.69).toFixed(1)}s（${((t10 - 1.69) / T).toFixed(1)} 个往返）`);
}

// ---- 10. 小抖叠浪与消浪 ----
console.log('\n[10] 小抖叠浪（自由端，两下中位小抖在目标相遇）');
for (const xs of [0.3, 0.5, 0.7]) {
  const D = 0.18, t1 = 0.4, t2 = t1 + (2 - 2 * xs) / P.c;
  const h = sum(pulseRel(t1, D, 0.5), pulseRel(t2, D, 0.5));
  const grid = []; for (let x = 0.05; x <= 0.9501; x += 0.0125) grid.push(+x.toFixed(4));
  const r = scan(mk({ far: 'free' }), h, t2 + D + 2.4, grid);
  const body = Math.max(...grid.map((x, j) => Math.abs(x - xs) <= 0.0251 ? r.sp[j] : 0)), away = Math.max(...grid.map((x, j) => Math.abs(x - xs) > 0.10 ? r.sp[j] : 0));
  console.log(`  目标 ${xs * 100}%: 体宽内 S+ ${body.toFixed(2)}，10% 以外 ${away.toFixed(2)}，藤下侧全程最大 ${Math.max(...r.sn).toFixed(2)}`);
}
console.log('[10b] 消浪（固定端）：满幅朝上大甩的回波冲着 50% 处藤下的朋友；白蛾到它身上时再朝上补一下');
for (const [a2, d] of [[0, 0], [0.5, 0], [0.7, 0], [0.7, -0.05], [0.7, 0.05], [0.7, 0.08], [1.0, 0]]) {
  const D = 0.18, t1 = 1.6, t2 = t1 + (2 - 2 * 0.5) / P.c + d;
  const h = a2 === 0 ? keys([[0.2, 0], [1.2, -0.5], [t1, -0.5], [t1 + D / 2, 0.5], [t1 + D, -0.5]]) : keys([[0.2, 0], [1.2, -0.5], [t1, -0.5], [t1 + D / 2, 0.5], [t1 + D, -0.5], [t2, -0.5], [t2 + D / 2, -0.5 + a2], [t2 + D, -0.5]]);
  const xs = [0.4, 0.45, 0.475, 0.5, 0.525, 0.55, 0.6];
  const r = scan(mk({ far: 'fixed' }), h, t2 + 0.8, xs, { from: t1 + 0.5 / P.c + 0.25 });   // 只看回波经过 50% 前后
  console.log(`  第二下幅度 ${a2}${d ? `，${d > 0 ? '晚' : '早'}${Math.abs(d * 1000)}ms` : ''}: 藤下 S- 在 40/45/47.5/50/52.5/55/60% = ${r.sn.map(f2).join(' ')}`);
}

// ---- 11. 其它首版藤种：吸波端（嫩梢藤）、慢藤（雨湿藤）、快藤（草绳）----
console.log('\n[11] 其它藤种');
{ // 吸波端：对端加辐射边界（u_t = -c u_x）
  const vn = mk({ far: 'free' }), h = G['满幅大甩 -.5→+.5→-.5 (0.18s)']; const C = P.c * P.dt * P.M; let back = 0;
  for (let s = 0; s < Math.round(5 / vn.dt); s++) { const uM1 = vn.u[vn.M - 1], uM = vn.u[vn.M]; vn.step(h(vn.t + vn.dt)); vn.u[vn.M] = uM - C * (uM - uM1); vn.v[vn.M] = (vn.u[vn.M] - uM) / vn.dt; if (vn.t > 1.69 + 1.2 / P.c) back = Math.max(back, Math.abs(vn.at(0.5) + 0.5)); }
  console.log(`  嫩梢藤（吸波端）: 满幅大甩后回到中点的回波高度 ${back.toFixed(3)}（自由端/固定端约 0.7）`);
}
for (const [name, c, gamma, dt, M, far] of [['雨湿藤（单程 1.7 秒，自由端）', 0.6, 0.075, 1 / 120, 160, 'free'], ['草绳（单程 0.6 秒，固定端）', 1 / 0.6, 0.25, 1 / 240, 120, 'fixed']]) {
  const save = { ...P }; Object.assign(P, { c, gamma, dt, M, eta: 5e-4 * c * c * c });
  const out = far === 'free' ? [0, 0.05, 0.08, 0.1, 0.15].map(d => `${d ? '晚' + d * 1000 + 'ms' : '准时'} ${meet('free', 0.5, d).body.toFixed(2)}`).join(' | ') : '（首版不放重型敌人）';
  const single = scan(mk({ far }), G['满幅甩到顶停住 -.5→+.5'], 7, MID, { from: 1.5 });
  const small = scan(mk({ far }), G['中位小抖 0→+.5→0 (0.18s)'], 7, MID);
  console.log(`  ${name} c=${c.toFixed(2)} γ=${gamma} M=${M} dt=1/${Math.round(1 / dt)} 库朗数 ${(c * dt * M).toFixed(2)}: 叠浪（目标 50%，体宽）${out}；甩到顶停住（中段）S+ ${rng(single.sp)}；中位小抖 S+ ${rng(small.sp)}`);
  Object.assign(P, save);
}

{ // 月下摇篮藤：固定端，阻尼更小（γ=0.10），幼崽挂在中点
  const save = { ...P }; Object.assign(P, { gamma: 0.10 });
  const per = T / 2, xs = [0.25, 0.475, 0.4875, 0.5, 0.5125, 0.525, 0.75];
  const one = (amp, kp = 1) => { const pp = per * kp; const h = t => t < 8 * pp ? Math.min(1, 0.4 + 0.2 * Math.floor(t / pp)) * amp * Math.sin(2 * Math.PI * t / pp) : 0; const r = scan(mk({ far: 'fixed' }), h, 8 * pp, xs); return { anti: Math.min(Math.max(r.sp[0], r.sn[0]), Math.max(r.sp[6], r.sn[6])), node: Math.max(...[1, 2, 3, 4, 5].map(j => Math.max(r.sp[j], r.sn[j]))) }; };
  const a = one(0.5), b = one(0.35);
  console.log(`  月下摇篮藤（固定端，γ=0.10）: 摇 ±0.5 波腹 ${a.anti.toFixed(2)} 波节 ${a.node.toFixed(2)}；摇 ±0.35 波腹 ${b.anti.toFixed(2)} 波节 ${b.node.toFixed(2)}；节拍偏差(±0.5) ` + [0.95, 0.97, 1.03, 1.05, 1.1].map(k => `×${k}: ${one(0.5, k).anti.toFixed(2)}`).join(' '));
  const st = scan(mk({ far: 'fixed' }), G['满幅甩到顶停住 -.5→+.5'], 7, MID, { from: 1.5 }), sm = scan(mk({ far: 'fixed' }), G['中位小抖 0→+.5→0 (0.18s)'], 7, [0.5]);
  console.log(`    同一根藤上：甩到顶停住（中段）S+ ${rng(st.sp)}；一下中位小抖经过中点时藤下 S- ${sm.sn[0].toFixed(2)}、藤上 S+ ${sm.sp[0].toFixed(2)}`);
  Object.assign(P, save);
}

// ---- 12. 蓄力方式对满幅大甩的影响；以及随机搜索"任意单个手势"的上限 ----
function rest(vn, p0) { for (let i = 0; i <= vn.M; i++) vn.u[i] = vn.far === 'free' ? p0 : p0 * (1 - i / vn.M); vn.hPrev = p0; }
function scanFrom(far, p0, h, tEnd, xs) {       // 从"手静止在 p0、藤已静"出发
  const vn = mk({ far }); rest(vn, p0);
  const k = 1 - Math.exp(-vn.dt / TAU), y = xs.map(x => vn.at(x)), sp = xs.map(() => 0), sn = xs.map(() => 0);
  for (let s = 0; s < Math.round(tEnd / vn.dt); s++) { vn.step(h(vn.t + vn.dt)); xs.forEach((x, j) => { const u = vn.at(x); y[j] += (u - y[j]) * k; if (u - y[j] > sp[j]) sp[j] = u - y[j]; if (y[j] - u > sn[j]) sn[j] = y[j] - u; }); }
  return { sp, sn };
}
console.log('\n[12] 满幅大甩（0.18s 上去再回底）在不同蓄力方式下，10%–80% 处的 S+');
const X8 = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
for (const far of ['free', 'fixed']) {
  const a = scanFrom(far, -0.5, keys([[0.3, -0.5], [0.39, 0.5], [0.48, -0.5]]), 4, X8);
  const b = scanFrom(far, 0, keys([[0.1, 0], [0.6, -0.5], [0.69, 0.5], [0.78, -0.5]]), 4, X8);
  const c = scanFrom(far, 0, keys([[0.1, 0], [0.4, -0.5], [0.49, 0.5], [0.58, -0.5]]), 4, X8);
  const d = scanFrom(far, 0, keys([[0.1, 0], [1.1, -0.5], [1.5, -0.5], [1.59, 0.5], [1.68, -0.5]]), 5, X8);
  const e = scanFrom(far, 0, keys([[0.1, 0], [0.6, -0.5], [0.69, 0.5]]), 4, X8);
  console.log(`  ${far === 'free' ? '自由端' : '固定端'}: 手早已在底 ${rng(a.sp)} | 下沉0.5s紧接着甩 ${rng(b.sp)} | 下沉0.3s紧接着甩 ${rng(c.sp)} | 下沉1s停0.4s再甩 ${rng(d.sp)} | 下沉0.5s甩到顶停住(手机上滑) ${rng(e.sp)}`);
}
{
  let seed = 12345; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const N = Number(process.env.MC || 600);
  for (const far of ['free', 'fixed']) {
    let best = 0, bestDesc = '', bestN = 0;
    for (let n = 0; n < N; n++) {
      const p0 = rnd() - 0.5, segs = 1 + Math.floor(rnd() * 3), kf = [[0.2, p0]]; let t = 0.2; const desc = [p0.toFixed(2)];
      for (let i = 0; i < segs; i++) { t += 0.05 + rnd() * 0.2; const p = rnd() < 0.6 ? (rnd() < 0.5 ? -0.5 : 0.5) : rnd() - 0.5; kf.push([t, p]); desc.push(`${p.toFixed(2)}@${(t - 0.2).toFixed(2)}s`); }
      const r = scanFrom(far, p0, keys(kf), 3.2, X8);
      const m = Math.max(...r.sp); if (m > best) { best = m; bestDesc = desc.join(' → '); } bestN = Math.max(bestN, ...r.sn);
    }
    console.log(`  随机搜索 ${N} 个"0.65 秒内最多三段"的任意手势（${far === 'free' ? '自由端' : '固定端'}，10%–80%）: 最大 S+ ${best.toFixed(2)}（${bestDesc}），最大 S- ${bestN.toFixed(2)}`);
  }
}
