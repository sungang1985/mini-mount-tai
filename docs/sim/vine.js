'use strict';
// 抖藤核心：一维阻尼波动方程，半隐式欧拉（= 蛙跳/Verlet），固定步长。
// 单位：藤长 L = 1；位移也以藤长计；时间秒。
//   u_tt = c^2 u_xx - 2*gamma*u_t + eta*u_xxt
// 节点 0 = 手；节点 M = 对端（fixed / free）。

class Vine {
  constructor(o = {}) {
    this.M = o.M ?? 96;
    this.c = o.c ?? 1 / 0.6;
    this.gamma = o.gamma ?? 0.35;      // 振幅衰减率 1/s（振幅 ~ e^{-gamma t}）
    this.eta = o.eta ?? 0;             // 频率相关阻尼（Kelvin-Voigt），单位 L^2/s
    this.far = o.far ?? 'fixed';       // 'fixed' | 'free'
    this.dt = o.dt ?? 1 / 240;
    this.handB = o.handB ?? 0;         // 0 = 硬握（反射 -1）；1 = 完全放松（吸收）
    this.tauS = o.tauS ?? 0.35;        // 软手回正时间常数
    this.tauLP = o.tauLP ?? 0;         // >0：对手边斜率做高通（去掉静态倾斜），消除"悬停下垂"
    this.sBar = 0;
    this.coulomb = o.coulomb ?? 0;     // 干摩擦（幅度相关阻尼）实验项
    this.squelchE = o.squelchE ?? 0;   // 能量静噪阈值（0 = 关）
    this.squelchG = o.squelchG ?? 0;   // 静噪时追加的 gamma
    this.mass = o.mass || null;        // 每节点质量倍率（结/重果）
    const n = this.M + 1;
    this.u = new Float64Array(n);
    this.v = new Float64Array(n);
    this.a = new Float64Array(n);
    this.t = 0;
    this.hPrev = 0;
    this.extraG = 0;
  }
  get dx() { return 1 / this.M; }
  get courant() { return this.c * this.dt * this.M; }
  step(h) {
    const { u, v, a, M, dt } = this;
    const k2 = (this.c * M) ** 2;           // c^2/dx^2
    const ev = this.eta * M * M;            // eta/dx^2
    const damp = Math.exp(-2 * (this.gamma + this.extraG) * dt);
    const u0 = u[0], u1 = u[1];
    for (let i = 1; i < M; i++) {
      a[i] = k2 * (u[i - 1] - 2 * u[i] + u[i + 1]) + ev * (v[i - 1] - 2 * v[i] + v[i + 1]);
    }
    if (this.far === 'free') a[M] = 2 * k2 * (u[M - 1] - u[M]) + 2 * ev * (v[M - 1] - v[M]);
    else a[M] = 0;
    if (this.mass) for (let i = 1; i <= M; i++) a[i] /= this.mass[i];
    const last = this.far === 'free' ? M : M - 1;
    const mu = this.coulomb;
    for (let i = 1; i <= last; i++) {
      let vi = v[i] * damp + a[i] * dt;
      if (mu > 0) { const d = mu * dt; vi = vi > d ? vi - d : vi < -d ? vi + d : 0; }
      v[i] = vi;
      u[i] += vi * dt;
    }
    // 手
    const b = this.handB;
    if (b === 0) u[0] = h;
    else {
      const s = u1 - u0;
      if (this.tauLP > 0) this.sBar += (s - this.sBar) * dt / this.tauLP;
      u[0] = u0 + (1 + b) * (h - this.hPrev) + b * this.courant * (s - this.sBar) - (u0 - this.hPrev) * dt / this.tauS;
    }
    v[0] = (u[0] - u0) / dt;
    a[0] = 0;
    this.hPrev = h;
    this.t += dt;
    if (this.squelchE > 0) {
      const e = this.energy();
      const x = Math.min(1, e / this.squelchE);
      this.extraG = this.squelchG * (1 - x) * (1 - x);
    }
  }
  energy() { // 每单位线密度的总能量（动能+势能）
    const { u, v, M } = this;
    let e = 0;
    const k2 = (this.c * M) ** 2;
    for (let i = 0; i < M; i++) { const d = u[i + 1] - u[i]; e += 0.5 * k2 * d * d; }
    for (let i = 1; i <= M; i++) e += 0.5 * v[i] * v[i];
    return e / M;
  }
  maxAbs() { let m = 0; for (let i = 1; i <= this.M; i++) { const x = Math.abs(this.u[i]); if (x > m) m = x; } return m; }
  at(x) { // 线性插值读位移
    const f = x * this.M, i = Math.min(this.M - 1, Math.floor(f)), w = f - i;
    return this.u[i] * (1 - w) + this.u[i + 1] * w;
  }
  vAt(x) { const f = x * this.M, i = Math.min(this.M - 1, Math.floor(f)), w = f - i; return this.v[i] * (1 - w) + this.v[i + 1] * w; }
  aAt(x) { const f = x * this.M, i = Math.min(this.M - 1, Math.floor(f)), w = f - i; return this.a[i] * (1 - w) + this.a[i + 1] * w; }
}

// Hann 脉冲（抖一下：上去再回来），t0 起始，D 持续，峰在 t0 + D/2
function hann(t, t0, D, A) {
  const s = (t - t0) / D;
  return s <= 0 || s >= 1 ? 0 : A * 0.5 * (1 - Math.cos(2 * Math.PI * s));
}
// 多个抖动叠加成手的轨迹
function flicks(list) { return t => { let h = 0; for (const f of list) h += hann(t, f.t0, f.D, f.A); return h; }; }

// 以理想连续输入（每个子步直接求 h(t)）运行
function run(vine, hand, tEnd, onStep) {
  const n = Math.round((tEnd - vine.t) / vine.dt);
  for (let k = 0; k < n; k++) {
    vine.step(hand(vine.t + vine.dt));
    if (onStep) onStep(vine);
  }
  return vine;
}

// 记录探针：返回 {t:[], u:[]...}
function probe(vine, hand, tEnd, xs) {
  const rec = xs.map(() => ({ t: [], u: [], v: [], a: [] }));
  run(vine, hand, tEnd, vn => {
    xs.forEach((x, j) => { rec[j].t.push(vn.t); rec[j].u.push(vn.at(x)); rec[j].v.push(vn.vAt(x)); rec[j].a.push(vn.aAt(x)); });
  });
  return rec;
}
// 在时间窗内找 |y| 的峰（带抛物线细化），返回 {t, y}
function peakIn(ts, ys, t0, t1, signed = true) {
  let bi = -1, bv = -1;
  for (let i = 0; i < ts.length; i++) {
    if (ts[i] < t0 || ts[i] > t1) continue;
    const a = Math.abs(ys[i]); if (a > bv) { bv = a; bi = i; }
  }
  if (bi <= 0 || bi >= ts.length - 1) return { t: ts[bi], y: ys[bi] };
  const y0 = ys[bi - 1], y1 = ys[bi], y2 = ys[bi + 1];
  const den = y0 - 2 * y1 + y2;
  const off = den !== 0 ? 0.5 * (y0 - y2) / den : 0;
  const dtp = ts[1] - ts[0];
  return { t: ts[bi] + off * dtp, y: y1 - 0.25 * (y0 - y2) * off };
}
function rms(ys, ts, t0, t1) { let s = 0, n = 0; for (let i = 0; i < ys.length; i++) if (ts[i] >= t0 && ts[i] <= t1) { s += ys[i] * ys[i]; n++; } return Math.sqrt(s / Math.max(1, n)); }
function maxAbsIn(ys, ts, t0, t1) { let m = 0; for (let i = 0; i < ys.length; i++) if (ts[i] >= t0 && ts[i] <= t1) { const a = Math.abs(ys[i]); if (a > m) m = a; } return m; }
const f = (x, d = 3) => (x >= 0 ? ' ' : '') + x.toFixed(d);
// 可复现随机数
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

module.exports = { Vine, hann, flicks, run, probe, peakIn, rms, maxAbsIn, f, rng };
