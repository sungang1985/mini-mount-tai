// 抖藤核心积分器（参考实现）。单位：藤长=1，位移也以藤长计，时间=秒。节点 0=手，节点 M=对端。
// 方程：u_tt = c²·u_xx − 2γ·u_t + η·u_xxt，半隐式欧拉（等价蛙跳/Verlet），固定步长。
function createVine(o = {}) {
  const M = o.M ?? 96;
  return {
    M, c: o.c ?? 1 / 0.6,          // 波速（藤长/秒）；往返周期 T = 2/c
    gamma: o.gamma ?? 0.35,        // 均匀阻尼：振幅 ~ e^(−γt)；建议 γ·T ≈ 0.4
    eta: o.eta ?? 5e-4,            // 高频阻尼：越细碎的波死得越快
    freeEnd: !!o.freeEnd,          // 对端：false=固定（回波反相），true=自由（回波同相）
    soft: o.soft ?? 0.4,           // 手腕缓冲 b：0=硬握(反射−1)，0.4≈反射−0.5，1≈全吸收
    dt: o.dt ?? 1 / 240,           // 物理步长。稳定条件：(c·M·dt)² + (γ + 2η·M²)·dt < 1
    u: new Float32Array(M + 1), vel: new Float32Array(M + 1), acc: new Float32Array(M + 1),
    mass: new Float32Array(M + 1).fill(1),   // 每节点线密度倍率：湿/粗藤段、结、重果
    tens: new Float32Array(M + 1).fill(1),   // 每段张力倍率：垂藤越往下越小
    hand: 0, hPrev: 0, slope: 0, bank: 0,
  };
}
function stepVine(v, h) {          // 前进一个 dt；h = 这一子步结束时手的目标位置
  const { M, u, vel, acc, mass, tens, dt } = v;
  const k = (v.c * M) ** 2, e = v.eta * M * M, damp = Math.exp(-2 * v.gamma * dt);
  for (let i = 1; i < M; i++)
    acc[i] = (k * (tens[i] * (u[i + 1] - u[i]) - tens[i - 1] * (u[i] - u[i - 1]))
            + e * (vel[i - 1] - 2 * vel[i] + vel[i + 1])) / mass[i];
  acc[M] = v.freeEnd ? 2 * (k * tens[M - 1] * (u[M - 1] - u[M]) + e * (vel[M - 1] - vel[M])) / mass[M] : 0;
  const u0 = u[0], s = u[1] - u0;  // 手边斜率（用更新前的值）
  const last = v.freeEnd ? M : M - 1;
  for (let i = 1; i <= last; i++) { vel[i] = vel[i] * damp + acc[i] * dt; u[i] += vel[i] * dt; }
  // 手：硬握时 u[0]=h。带手腕缓冲时，来浪会把手带偏一点（部分吸收），静态仍回到 h。
  const b = v.soft;
  v.slope += (s - v.slope) * dt / 0.8;                 // 斜率的慢平均 = 静态倾斜，不参与吸收
  u[0] = b === 0 ? h
    : u0 + (1 + b) * (h - v.hPrev) + b * v.c * M * dt * (s - v.slope) - (u0 - v.hPrev) * dt / 0.25;
  vel[0] = (u[0] - u0) / dt;
  v.hPrev = h;
}
function advance(v, frameDt, pointer) {  // 每个渲染帧调用一次；pointer = 指针位置（已限幅到 ±R）
  v.bank += Math.min(frameDt, 0.1);      // 累加器；掉帧/切后台时最多补 0.1 秒
  const n = Math.floor(v.bank / v.dt + 1e-9);
  v.bank -= n * v.dt;
  const h0 = v.hand;
  for (let j = 1; j <= n; j++) stepVine(v, h0 + (pointer - h0) * j / n);  // 子步内线性插值
  if (n > 0) v.hand = pointer;
  return v.bank / v.dt;                  // 余量 α：渲染时画 u[i] + vel[i]·dt·α
}
// 甩飞判定：生物用"跟随点" y 追脚下的藤（时间常数 tauG），被甩开的距离超过抓握力就飞。
function updateCreature(cr, v, tauG = 0.2) { // 每个物理子步调用；cr = {x, grip, y}
  const f = cr.x * v.M, i = Math.min(v.M - 1, f | 0), w = f - i;
  const u = v.u[i] * (1 - w) + v.u[i + 1] * w;
  cr.y += (u - cr.y) * (1 - Math.exp(-v.dt / tauG));
  cr.stretch = Math.abs(u - cr.y);
  return cr.stretch > cr.grip;           // true = 甩飞
}
if (typeof module !== 'undefined') module.exports = { createVine, stepVine, advance, updateCreature };
