// 《小泰山：抖藤》灰盒原型的画面、输入与声音。规则在 core.js，物理在 sim.js。
(() => {
  'use strict';
  const Sim = VineSim, G = VineGame;
  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const C = { screen: css('--screen'), edge: css('--screen-edge'), ink: css('--ink'), vine: css('--vine'), kin: css('--kin'), seal: css('--seal'), lamp: css('--lamp') };
  const FONT = css('--font-body'), DISPLAY = css('--font-display');
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  if (!ctx.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };   // 旧浏览器退回直角

  // ---------- 状态 ----------
  let W = 0, H = 0, DPR = 1, portrait = false, L = null;
  let g = null, stageId = 'snakes', started = false, paused = false, mothOn = true, soundOn = true;
  let tOrigin = 0, pausedAt = 0, gameT = 0, lastFrameT = 0;
  const hand = { pos: 0, mode: 'idle', id: null, anchorY: 0, anchorPos: 0, recFrom: 0, recT: 0 };
  let yv = null, fire = null, fx = [], stamps = [], combo = 0, comboT = 0, beatN = 0;

  function layout() {
    DPR = Math.min(2, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    portrait = H > W * 1.05;
    // 横屏：藤横跨峡谷。竖屏：藤从左下斜向右上，底部五分之一只收输入、不画东西。
    L = portrait
      ? { hx: 0.17 * W, hy: 0.70 * H, fx: 0.91 * W, fy: 0.27 * H, unit: 0.105 * H }
      : { hx: 0.14 * W, hy: 0.58 * H, fx: 0.93 * W, fy: 0.58 * H, unit: 0.20 * H };
    L.finger = 0.30 * Math.min(W, H);                 // 手指移动这么多像素 = 1 手幅
  }
  const vx = x => L.hx + (L.fx - L.hx) * x;
  const vyRest = x => L.hy + (L.fy - L.hy) * x;
  const uAt = x => Sim.at(g.vine, clamp(x, 0, 1));
  const vy = x => vyRest(x) - uAt(x) * L.unit;

  // ---------- 声音（全部现场合成；抬起手指那一下才解锁） ----------
  let ac = null;
  function unlockAudio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { ac = null; } }
  function tone(freq, dur, type = 'triangle', vol = 0.15, slide = 0) {
    if (!ac || !soundOn || ac.state !== 'running') return;
    const t = ac.currentTime, o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(a).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }

  // ---------- 开局与场景 ----------
  const $ = id => document.getElementById(id);
  function newGame(id) {
    stageId = id; g = G.createGame(id, { seed: (Date.now() & 0xffff) + 1 });
    yv = new Float64Array(g.vine.M + 1); fire = new Float32Array(49).fill(1); fx = []; stamps = []; combo = 0;
    hand.pos = 0; hand.mode = 'idle'; hand.id = null;
    tOrigin = performance.now(); gameT = 0; pausedAt = 0; beatN = 0;
    document.querySelectorAll('#bar [data-stage]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.stage === id)));
    showCard(false);
  }
  function showCard(over) {
    const st = g.stage;
    $('st-title').textContent = over ? '族人走散了' : '小泰山 抖藤';
    $('st-goal').textContent = over ? `守了 ${Math.round(g.t)} 秒，得分 ${g.score}` : st.goal;
    $('st-how').textContent = over ? '' : ('ontouchstart' in window
      ? '手指在屏幕上上下拖：藤头跟着手指动。上滑一下就是一道朝上的浪。'
      : '上下移动鼠标：藤头跟着指针的高度动。先沉到底再甩到顶，浪更大。');
    $('st-go').textContent = over ? '再来' : '握住藤头';
    $('start').hidden = false; started = false;
  }
  function begin() { unlockAudio(); if (g.over) newGame(stageId); $('start').hidden = true; started = true; paused = false; tOrigin = performance.now() - gameT * 1000; }
  $('start').addEventListener('pointerup', e => { e.preventDefault(); begin(); });
  $('st-go').addEventListener('click', begin);
  document.querySelectorAll('#bar [data-stage]').forEach(b => b.addEventListener('click', () => newGame(b.dataset.stage)));
  $('b-again').addEventListener('click', () => newGame(stageId));
  $('b-moth').addEventListener('click', e => { mothOn = !mothOn; e.currentTarget.setAttribute('aria-pressed', String(mothOn)); });
  $('b-sound').addEventListener('click', e => { soundOn = !soundOn; e.currentTarget.setAttribute('aria-pressed', String(soundOn)); unlockAudio(); });
  window.addEventListener('keydown', e => {
    const ids = ['snakes', 'gorilla', 'escort', 'rock', 'full'];
    if (e.key >= '1' && e.key <= '5') newGame(ids[+e.key - 1]); else if (e.key === 'r' || e.key === 'R') newGame(stageId);
    else if ((e.key === ' ' || e.key === 'Enter') && !started) begin();
  });

  // ---------- 输入：带时间戳的采样交给规则层 ----------
  const evT = e => clamp(((e.timeStamp || performance.now()) - tOrigin) / 1000, 0, gameT + 0.05);
  function setPause(p) { if (p === paused || !started) return; paused = p; if (p) pausedAt = performance.now(); else tOrigin += performance.now() - pausedAt; }
  function sample(e) {
    if (hand.mode === 'drag') {                          // 触屏：相对拖动，按下点即锚点；到头后锚点跟随，反向立即生效
      const p = hand.anchorPos + (hand.anchorY - e.clientY) / L.finger, pc = clamp(p, -0.5, 0.5);
      if (pc !== p) hand.anchorY = e.clientY + (pc - hand.anchorPos) * L.finger;
      hand.pos = pc;
    } else hand.pos = clamp((L.hy - e.clientY) / L.unit, -0.5, 0.5);   // 鼠标：指针的高度就是手的高度
    if (started && !paused && !g.over) G.pushPointer(g, evT(e), hand.pos);
  }
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') { hand.mode = 'mouse'; sample(e); return; }
    if (hand.id !== null) return;                        // 第二根手指忽略
    hand.id = e.pointerId; hand.mode = 'drag'; hand.anchorY = e.clientY; hand.anchorPos = hand.pos;
    try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 有的浏览器不支持 */ }
    e.preventDefault();
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { if (hand.mode !== 'drag') { hand.mode = 'mouse'; setPause(false); } else return; }
    else if (e.pointerId !== hand.id) return;
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (list && list.length) for (const ce of list) sample(ce); else sample(e);
  });
  function lift(e) {
    if (e.pointerType === 'mouse' || e.pointerId !== hand.id) return;
    hand.id = null; hand.mode = 'recenter'; hand.recFrom = hand.pos; hand.recT = gameT;   // 抬指：用 1.5 秒缓回中位
  }
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') setPause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });
  window.addEventListener('resize', layout);

  // ---------- 事件 → 特效与声音 ----------
  function onEvent(e) {
    if (e.type === 'stroke') tone(150 + 120 * e.amp, 0.16, 'triangle', 0.10 + 0.08 * e.amp, 0.7);
    else if (e.type === 'echo') tone(92, 0.2, 'sine', 0.22, 0.6);
    else if (e.type === 'fling') {
      combo = gameT - comboT < 1.2 ? combo + 1 : 0; comboT = gameT;
      tone(420 * Math.pow(1.122, Math.min(12, combo * 2)), 0.12, 'triangle', 0.16);
      if (e.stack) { tone(630, 0.3, 'triangle', 0.12); stamps.push({ x: e.x, t: gameT, text: '叠浪' }); }
      fx.push({ what: e.what, x: vx(e.x), y: vy(e.x), vx: (Math.random() - 0.3) * 160, vy: -e.side * (420 + Math.random() * 160), r: 0, vr: (Math.random() - 0.5) * 14, t: gameT, friend: false });
    } else if (e.type === 'lost') { tone(200, 0.4, 'sine', 0.18, 0.4); fx.push({ what: e.what, x: vx(e.x), y: vy(e.x), vx: 30, vy: 120, r: 0, vr: 3, t: gameT, friend: true }); stamps.push({ x: e.x, t: gameT, text: e.stack ? '叠浪打偏了' : e.echo ? '是回波' : '甩得太狠', small: true }); }
    else if (e.type === 'hang') tone(880, 0.09, 'sine', 0.12, 1.4);
    else if (e.type === 'woke') { tone(520, 0.25, 'sine', 0.14, 1.5); stamps.push({ x: e.x, t: gameT, text: '吵醒了', small: true }); }
    else if (e.type === 'saved') tone(660, 0.14, 'sine', 0.14, 1.25);
    else if (e.type === 'leak') { tone(110, 0.3, 'sawtooth', 0.12, 0.5); stamps.push({ x: 0.06, t: gameT, text: e.knife ? '猎刀' : (g.stage.lives ? '族人 −1' : '漏了'), small: true }); }
    else if (e.type === 'snap') { tone(70, 0.5, 'sawtooth', 0.25, 0.3); stamps.push({ x: 0.5, t: gameT, text: '藤断了' }); }
    else if (e.type === 'over') setTimeout(() => showCard(true), 900);
  }

  // ---------- 画 ----------
  function body(what, w, h, friend) {                    // 画一个脚踩原点、朝上站的剪影（灰盒：方块加圆头）
    ctx.fillStyle = friend ? C.kin : C.ink;
    if (what === 'snake') { ctx.beginPath(); ctx.ellipse(0, -h * 0.5, w * 0.7, h * 0.5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(-w * 0.75, -h * 0.75, h * 0.42, 0, 7); ctx.fill(); return; }
    if (what === 'bug') { ctx.beginPath(); ctx.ellipse(0, -h * 0.5, w * 0.5, h * 0.5, 0, 0, 7); ctx.fill(); return; }
    const leg = Math.min(h * 0.3, w * 0.5);
    ctx.fillRect(-w * 0.42, -leg, w * 0.2, leg); ctx.fillRect(w * 0.22, -leg, w * 0.2, leg);
    ctx.beginPath(); ctx.roundRect(-w * 0.5, -h, w, h - leg * 0.8, Math.min(w, h) * 0.25); ctx.fill();
    ctx.beginPath(); ctx.arc(-w * 0.42, -h - w * 0.08, w * 0.3, 0, 7); ctx.fill();
  }
  const SIZE = { bug: [0.012, 0.05], snake: [0.03, 0.09], leopard: [0.05, 0.30], gorilla: [0.07, 1.1], lioness: [0.07, 0.9], monkey: [0.03, 0.34], kala: [0.04, 0.44], baby: [0.025, 0.22] };

  function draw(dt) {
    const v = g.vine, M = v.M, len = Math.hypot(L.fx - L.hx, L.fy - L.hy), night = stageId === 'rock';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // 幕布：灯在后面，四周暗下去
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.max(W, H) * 0.75);
    bg.addColorStop(0, night ? '#d9dccb' : '#fbf1d3'); bg.addColorStop(0.55, night ? '#a9b3a6' : C.screen); bg.addColorStop(1, night ? '#55615f' : C.edge);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (night) { ctx.fillStyle = 'rgba(255,250,225,0.85)'; ctx.beginPath(); ctx.arc(W * 0.72, H * 0.2, Math.min(W, H) * 0.07, 0, 7); ctx.fill(); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // 对端
    const fyTip = L.fy - (v.freeEnd ? v.u[M] * L.unit : 0);
    ctx.fillStyle = C.ink; ctx.strokeStyle = C.ink;
    if (g.vineType.absorb) { for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(L.fx + 14 + Math.cos(i * 2.4) * 22, L.fy + Math.sin(i * 1.7) * 26, 20, 0, 7); ctx.fill(); } }
    else if (v.freeEnd) { ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(W + 20, L.fy - L.unit * 0.9); ctx.quadraticCurveTo(L.fx + 46, L.fy - L.unit * 0.8, L.fx + 6, fyTip); ctx.stroke(); ctx.beginPath(); ctx.arc(L.fx + 4, fyTip + 7, 9, 0, 7); ctx.fill(); }
    else ctx.fillRect(L.fx, Math.min(L.fy, L.hy) - L.unit * 1.6, W - L.fx + 4, H);

    // 树枝、小泰山、身后的族人
    const handY = L.hy - v.u[0] * L.unit, taut = Math.abs(hand.pos) > 0.47;
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.moveTo(-4, L.hy + L.unit * 0.42); ctx.quadraticCurveTo(L.hx * 0.6, L.hy + L.unit * 0.30, L.hx + 4, L.hy + L.unit * 0.36); ctx.lineTo(L.hx + 4, L.hy + L.unit * 0.50); ctx.quadraticCurveTo(L.hx * 0.6, L.hy + L.unit * 0.46, -4, L.hy + L.unit * 0.62); ctx.fill();
    const sx = L.hx - Math.max(26, L.unit * 0.34), sy = L.hy + L.unit * 0.36, s = Math.max(15, L.unit * 0.17);
    if (g.stage.lives) { for (let i = 0; i < g.tribe; i++) { ctx.save(); ctx.translate(sx - (i + 1) * s * 1.25, sy); body('monkey', s * 0.8, s * 1.5, true); ctx.restore(); } }
    ctx.fillStyle = C.ink; ctx.beginPath(); ctx.roundRect(sx - s * 0.6, sy - s * 2.1, s * 1.2, s * 2.1, s * 0.4); ctx.fill(); ctx.beginPath(); ctx.arc(sx, sy - s * 2.6, s * 0.55, 0, 7); ctx.fill();
    ctx.strokeStyle = C.ink; ctx.lineWidth = taut ? s * 0.34 : s * 0.42; ctx.beginPath(); ctx.moveTo(sx + s * 0.3, sy - s * 1.7); ctx.lineTo(L.hx, handY); ctx.stroke();
    if (g.stage.lives) { ctx.strokeStyle = g.knife ? C.seal : 'rgba(31,26,23,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx - s * 0.2, sy - s * 0.9); ctx.lineTo(sx + s * 0.5, sy - s * 0.3); ctx.stroke(); }

    // 藤：粗细就是耐久；甩得狠的地方朝鼓出的一侧泛白
    const k = 1 - Math.exp(-dt / Sim.TAU); for (let i = 0; i <= M; i++) yv[i] += (v.u[i] - yv[i]) * k;
    const wear = clamp(v.wear / g.budget, 0, 1), thick = (6.5 - 4 * wear) * (portrait ? 0.9 : 1);
    ctx.beginPath(); for (let i = 0; i <= M; i++) { const x = i / M, px = vx(x), py = vyRest(x) - v.u[i] * L.unit; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.strokeStyle = wear > 0.75 ? '#7a5a2a' : wear > 0.5 ? '#55682f' : C.vine; ctx.lineWidth = thick; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,253,240,0.9)';
    for (let i = 1; i < M; i++) { const sI = v.u[i] - yv[i], a = clamp((Math.abs(sI) - 0.18) / 0.7, 0, 1); if (a <= 0) continue; const x = i / M, off = (sI > 0 ? -1 : 1) * thick * 0.6; ctx.globalAlpha = a; ctx.lineWidth = thick * 0.7; ctx.beginPath(); ctx.moveTo(vx(x - 0.5 / M), vyRest(x) - v.u[i] * L.unit + off); ctx.lineTo(vx(x + 0.5 / M), vyRest(x) - v.u[i] * L.unit + off); ctx.stroke(); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = taut ? '#fffdf0' : C.ink; ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(L.hx, handY, taut ? 7 : 5.5, 0, 7); ctx.fill(); ctx.stroke();
    // 耐久：藤头旁的一小段刻度
    ctx.fillStyle = 'rgba(31,26,23,0.25)'; ctx.fillRect(L.hx - 26, L.hy + L.unit * 0.66, 52, 5); ctx.fillStyle = wear > 0.75 ? C.seal : C.vine; ctx.fillRect(L.hx - 26, L.hy + L.unit * 0.66, 52 * (1 - wear), 5);

    // 摇的场景：鼓点引导与萤火虫（只落在不动的地方）
    if (g.stage.metronome) {
      const per = 1 / v.c, ph = (gameT % per) / per, guideY = L.hy - 0.3 * Math.sin(2 * Math.PI * ph) * L.unit;
      ctx.strokeStyle = 'rgba(31,26,23,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([3, 5]); ctx.beginPath(); ctx.arc(L.hx, guideY, 12, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      const n = Math.floor(gameT / (per / 2)); if (n !== beatN) { beatN = n; if (started && !paused) tone(n % 2 ? 300 : 400, 0.05, 'square', 0.05); }
      const pulse = 1 - ((gameT % (per / 2)) / (per / 2)); ctx.fillStyle = C.ink; ctx.beginPath(); ctx.ellipse(W * 0.5, H * (portrait ? 0.12 : 0.9), 26 + 6 * pulse, 12 + 3 * pulse, 0, 0, 7); ctx.fill();
      for (let j = 0; j < fire.length; j++) {
        const x = 0.02 + 0.96 * j / (fire.length - 1), i = Math.round(x * M), act = Math.abs(v.u[i] - yv[i]) + Math.abs(v.vel[i]) * 0.08;
        fire[j] = clamp(fire[j] + (act < 0.07 ? dt / 0.9 : -dt / 0.12), 0, 1); if (fire[j] <= 0.02) continue;
        const px = vx(x), py = vy(x) - 9; ctx.globalAlpha = fire[j]; const gl = ctx.createRadialGradient(px, py, 0, px, py, 11); gl.addColorStop(0, C.lamp); gl.addColorStop(1, 'rgba(240,180,41,0)'); ctx.fillStyle = gl; ctx.fillRect(px - 11, py - 11, 22, 22); ctx.fillStyle = '#fff6c9'; ctx.beginPath(); ctx.arc(px, py, 2.4, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 生物
    const mo = mothOn && !g.stage.metronome ? G.moth(g) : null;   // 摇的时候满藤都是浪，白蛾只会添乱
    for (const cr of g.creatures) {
      const T = G.TYPES[cr.type], sz = SIZE[cr.type], w = Math.max(9, sz[0] * len), hgt = Math.max(8, sz[1] * L.unit), px = vx(cr.x), py = vy(cr.x), up = cr.side >= 0;
      if (cr.landIn > 0) {                               // 还没落藤：头顶的枝条在晃
        const a = 1 - cr.landIn, yy = py - (up ? 1 : -1) * (hgt + L.unit * 0.9 * cr.landIn);
        ctx.globalAlpha = 0.25 + 0.6 * a; ctx.save(); ctx.translate(px + Math.sin(gameT * 40) * 3 * cr.landIn, yy); if (!up) ctx.scale(1, -1); body(cr.type, w, hgt, !!T.friend); ctx.restore(); ctx.globalAlpha = 1; continue;
      }
      const gripLine = (cr.grip / 0.8) * L.unit;        // 肩线：浪尖高过它才飞（近似）
      if (cr.type !== 'bug') { ctx.strokeStyle = T.friend ? 'rgba(29,91,120,0.55)' : 'rgba(31,26,23,0.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); const gy = vyRest(cr.x) - (up ? 1 : -1) * gripLine; ctx.beginPath(); ctx.moveTo(px - w * 0.9 - 6, gy); ctx.lineTo(px + w * 0.9 + 6, gy); ctx.stroke(); ctx.setLineDash([]); }
      if (mo && T.heavy && Math.abs(mo.x - cr.x) < 0.05) { ctx.fillStyle = 'rgba(240,180,41,0.55)'; ctx.fillRect(px - 5, py - gripLine - 14, 10, gripLine + 28); }
      const wob = cr.react >= 0.5 ? Math.sin(gameT * 30 + cr.id) * (cr.react >= 0.8 ? 0.22 : 0.09) : 0;
      ctx.save(); ctx.translate(px, py); ctx.rotate(wob);
      if (up) body(cr.type, w, hgt, false);
      else {                                             // 吊在藤下
        ctx.strokeStyle = C.kin; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-w * 0.25, 0); ctx.lineTo(-w * 0.25, hgt * 0.3); if (cr.state !== 'hang') { ctx.moveTo(w * 0.25, 0); ctx.lineTo(w * 0.25, hgt * 0.3); } ctx.stroke();
        ctx.translate(0, hgt * 0.25); ctx.scale(1, -1); body(cr.type, w, hgt * 0.8, true);
      }
      ctx.restore();
      if (T.sleeper) { ctx.fillStyle = cr.awake > 0 ? C.seal : C.kin; ctx.font = `italic 15px ${FONT}`; ctx.fillText(cr.awake > 0 ? '！' : 'z z', px + w + 4, py + hgt * 0.5); }
      if (cr.state === 'hang') { ctx.fillStyle = C.seal; ctx.font = `700 18px ${FONT}`; ctx.fillText('！', px + w * 0.7, py + hgt * 0.4); }
    }

    // 白蛾：此刻再出手，两浪在它这里相遇。飞在回波将要鼓起的那一侧
    if (mo) {
      const px = vx(mo.x), py = vy(mo.x) - mo.side * 16, fl = Math.sin(gameT * 26) * 0.5;
      const gl = ctx.createRadialGradient(px, py, 0, px, py, 20); gl.addColorStop(0, 'rgba(255,252,235,0.95)'); gl.addColorStop(1, 'rgba(255,252,235,0)'); ctx.fillStyle = gl; ctx.fillRect(px - 20, py - 20, 40, 40);
      ctx.fillStyle = '#fffdf3'; ctx.strokeStyle = C.ink; ctx.lineWidth = 1.3;
      for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.ellipse(px + sgn * 6, py - 1, 7, 4 + fl, sgn * 0.5, 0, 7); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(px, py, 2.2, 0, 7); ctx.fill();
    }

    // 飞出去的、朱印
    for (let i = fx.length - 1; i >= 0; i--) {
      const p = fx[i], age = gameT - p.t; if (age > 1.6) { fx.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.r += p.vr * dt;
      const sz = SIZE[p.what]; ctx.globalAlpha = clamp(1.6 - age, 0, 1); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); body(p.what, Math.max(9, sz[0] * len), Math.max(8, Math.min(sz[1], 0.5) * L.unit), p.friend); ctx.restore();
    }
    ctx.globalAlpha = 1;
    for (let i = stamps.length - 1; i >= 0; i--) {
      const st = stamps[i], age = gameT - st.t; if (age > 1.3) { stamps.splice(i, 1); continue; }
      const px = clamp(vx(st.x), 70, W - 70), py = vyRest(st.x) - L.unit * (st.small ? 0.9 : 1.5);
      ctx.globalAlpha = clamp(1.3 - age, 0, 1) * (age < 0.08 ? age / 0.08 : 1); ctx.fillStyle = C.seal; ctx.strokeStyle = C.seal; ctx.lineWidth = 2.5;
      ctx.font = `${st.small ? 22 : 34}px ${DISPLAY}`; ctx.textAlign = 'center'; const tw = ctx.measureText(st.text).width;
      ctx.strokeRect(px - tw / 2 - 9, py - (st.small ? 24 : 36), tw + 18, st.small ? 32 : 48); ctx.fillText(st.text, px, py); ctx.textAlign = 'left';
    }
    ctx.globalAlpha = 1;

    // 计数（灰盒用；竖屏时放在上方，底部留给手指）
    const S = g.stats, bits = [];
    if (stageId === 'snakes') bits.push(S.firstSnakeKill !== null ? `第一条蛇用时 ${S.firstSnakeKill.toFixed(1)} 秒` : '抖掉字虫，等第一条蛇');
    if (stageId === 'full') bits.push(`得分 ${g.score}`, `族人 ${g.tribe}`);
    bits.push(`甩飞 ${S.kills}`); if (S.stack) bits.push(`叠浪 ${S.stack}`); if (S.leaked) bits.push(`漏 ${S.leaked}`);
    if (S.saved || S.lost) bits.push(`护送 ${S.saved}`, `甩落 ${S.lost}`); if (S.woke) bits.push(`吵醒 ${S.woke}`); if (S.snaps) bits.push(`断藤 ${S.snaps}`);
    ctx.fillStyle = C.ink; ctx.font = `15px ${FONT}`; const barH = document.getElementById('bar').offsetHeight;
    ctx.fillText(`${g.vineType.name} · 对端：${g.vineType.end}`, 14, barH + 20); ctx.fillText(bits.join('　'), 14, barH + 42);
    if (paused && started) { ctx.fillStyle = 'rgba(31,26,23,0.45)'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = C.screen; ctx.font = `34px ${DISPLAY}`; ctx.textAlign = 'center'; ctx.fillText('把指针移回画面继续', W / 2, H / 2); ctx.textAlign = 'left'; }
  }

  // ---------- 主循环 ----------
  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrameT) / 1000 || 0.016); lastFrameT = now;
    if (started && !paused && !g.over) {
      gameT = (now - tOrigin) / 1000;
      if (hand.mode === 'recenter') { const s = clamp((gameT - hand.recT) / 1.5, 0, 1); hand.pos = hand.recFrom * 0.5 * (1 + Math.cos(Math.PI * s)); if (s >= 1) hand.mode = 'idle'; }
      G.pushPointer(g, gameT, hand.pos); G.advance(g);
      for (const e of G.drain(g)) onEvent(e);
    }
    draw(dt);
    requestAnimationFrame(frame);
  }

  layout(); newGame('snakes'); requestAnimationFrame(frame);
  window.__vine = { get g() { return g; }, hand, newGame, begin };   // 给自动化试玩用
})();
