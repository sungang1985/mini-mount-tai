// 《小泰山：抖藤》灰盒原型的规则层。不碰 DOM，浏览器和 Node 都能跑（test.js 用脚本机器人驱动它）。
// 数值出处：docs/game-design.md 第 5 节与 docs/sim/baseline.js。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sim.js'));
  else root.VineGame = factory(root.VineSim);
})(typeof self !== 'undefined' ? self : this, function (Sim) {
  'use strict';

  // side: +1 走在藤上，-1 吊在藤下，0 = 两侧都有（字虫）。speed: 藤长/秒。
  const TYPES = {
    bug:     { name: '字虫',   side: 0,  grip: 0.05, speed: 0,    score: 5 },
    snake:   { name: '蛇',     side: +1, grip: 0.25, speed: 0.05, score: 25 },
    leopard: { name: '豹',     side: +1, grip: 0.45, speed: 0.12, score: 45 },
    gorilla: { name: '大猩猩', side: +1, grip: 1.05, speed: 0.05, score: 105, heavy: true },
    lioness: { name: '母狮',   side: +1, grip: 1.10, speed: 0.07, score: 110, heavy: true, crouchAt: 0.30, crouchFor: 0.4, pounce: 0.35 },
    monkey:  { name: '小猿',   side: -1, grip: 0.75, speed: 0.07, friend: true, worth: 1 },
    kala:    { name: '卡拉',   side: -1, grip: 0.85, speed: 0.05, friend: true, worth: 2 },
    baby:    { name: '幼崽',   side: -1, grip: 0.55, speed: 0,    friend: true, sleeper: true },   // 试玩版放宽：起摇的头一道浪不该吵醒它
  };

  const VINES = {
    tender: { name: '嫩梢藤', end: '叶丛（没有回波）', absorb: true, gamma: 0.15 },
    trunk:  { name: '象鼻藤', end: '象鼻（回波原样）', freeEnd: true, gamma: 0.15 },
    oak:    { name: '老干藤', end: '树干（回波颠倒）', gamma: 0.15 },
    cradle: { name: '月下摇篮藤', end: '树干（回波颠倒）', gamma: 0.10 },
  };

  const HAND_X = 0.03;        // 到这里算“摸到手边”
  const NEAR = 0.06;          // 浪头标记离生物多近算“在它脚下”
  const STROKE_SPEED = 1.0;   // 手速超过它才算“一下”，也才磨损藤
  const STROKE_MIN = 0.15;    // 一下的最小位移（手幅）
  const MOTH_LEAD = 0.15;     // 白蛾比真正的相遇点早这么多秒：人看到它到了才动手，浪尖还要半个手势才离手

  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- 各场景的导演：决定什么时候放谁上藤 ----------
  const STAGES = {
    snakes: {
      title: '蛇', goal: '第一条蛇出现后，多快能把它抖飞', vine: 'tender', budget: 60, lives: false,
      init(g) { for (let i = 0; i < 10; i++) spawn(g, 'bug', 0.15 + i * 0.03, { side: i % 2 ? -1 : 1 }); g.d = { phase: 0, wait: 0 }; },
      direct(g, dt) {
        const d = g.d, alive = g.creatures.filter(c => c.type !== 'bug').length, bugs = g.creatures.filter(c => c.type === 'bug').length;
        if (d.phase === 0 && bugs <= 5) { d.phase = 1; g.stats.firstSnakeId = spawn(g, 'snake', 0.30, { drop: true }).id; g.stats.firstSnakeAt = g.t + 1; }
        else if (d.phase === 1 && alive === 0) { d.phase = 2; [0.20, 0.275, 0.35].forEach(x => spawn(g, 'snake', x, { drop: true })); }
        else if (d.phase === 2 && alive === 0) { d.phase = 3; spawn(g, 'snake', 0.985); d.wait = 4; }
        else if (d.phase === 3) { d.wait -= dt; if (d.wait <= 0) { g.rnd() < 0.5 ? spawn(g, 'snake', 0.985) : spawn(g, 'snake', 0.4 + g.rnd() * 0.4, { drop: true }); d.wait = 2.2 + g.rnd() * 2.2; } }
      },
    },
    gorilla: {
      title: '大猩猩', goal: '一下甩不动它。先沉到底，甩到顶马上回底；白蛾快到它脚下时，再来同样的一下', vine: 'trunk', budget: 36, refill: true, lives: false,
      init(g) { g.d = { wait: 0.5, n: 0, taught: false }; },
      direct(g, dt) {
        const d = g.d; if (g.creatures.length) return;
        d.wait -= dt; if (d.wait > 0) return; d.wait = 1.5;
        // 先来一只豹教“大甩”：小抖甩不动它，甩飞过一只才放大猩猩
        if (!d.taught) { if (g.stats.kills > 0) d.taught = true; else { spawn(g, 'leopard', 0.6, { drop: true, speed: 0.04 }); return; } }
        spawn(g, 'gorilla', d.n === 0 ? 0.45 : 0.45 + g.rnd() * 0.35, { drop: true, speed: d.n === 0 ? 0.03 : 0.05 }); d.n++;
      },
    },
    escort: {
      title: '大猩猩 + 小猿', goal: '用同样的两下甩掉大猩猩，别甩掉吊在藤下的小猿', vine: 'trunk', budget: 36, refill: true, lives: false,
      init(g) { g.d = { wait: 0.5, mwait: 2.5, n: 0 }; },
      direct(g, dt) {
        const d = g.d;
        if (!g.creatures.some(c => c.type === 'gorilla')) { d.wait -= dt; if (d.wait <= 0) { spawn(g, 'gorilla', 0.5 + g.rnd() * 0.3, { drop: true }); d.wait = 1.5; } }
        d.mwait -= dt; if (d.mwait <= 0) { spawn(g, 'monkey', 0.985); d.mwait = 5 + g.rnd() * 3; }
      },
    },
    rock: {
      title: '摇', goal: '跟着鼓点缓缓摇，把豹甩下去，别吵醒正中的幼崽', vine: 'cradle', budget: 60, lives: false, metronome: true,
      init(g) { spawn(g, 'baby', 0.5); g.d = { wait: 2 }; },
      direct(g, dt) { const d = g.d; d.wait -= dt; if (d.wait <= 0) { spawn(g, 'leopard', 0.9, { drop: true }); d.wait = 3.5 + g.rnd() * 2.5; } },
    },
    full: {
      title: '一根藤', goal: '三个族人，一把猎刀，一根会磨断的藤。能守多久', vine: 'trunk', budget: 36, lives: true,
      init(g) { g.d = { wait: 1, every: 3.6, ramp: 20 }; },
      direct(g, dt) {
        const d = g.d; d.ramp -= dt; if (d.ramp <= 0) { d.ramp = 20; d.every = Math.max(1.7, d.every * 0.9); }
        d.wait -= dt; if (d.wait > 0) return; d.wait = d.every * (0.75 + g.rnd() * 0.5);
        const heavyOn = g.creatures.some(c => TYPES[c.type].heavy), r = g.rnd();
        const pick = r < 0.40 ? 'snake' : r < 0.62 ? 'leopard' : r < 0.82 ? 'monkey' : (heavyOn ? 'snake' : (g.t > 45 && g.rnd() < 0.4 ? 'lioness' : 'gorilla'));
        if (TYPES[pick].heavy) spawn(g, pick, 0.5 + g.rnd() * 0.3, { drop: true });
        else if (pick === 'monkey' || g.rnd() < 0.6) spawn(g, pick, 0.985);
        else spawn(g, pick, 0.35 + g.rnd() * 0.5, { drop: true });
      },
    },
  };

  function createGame(stageId, o = {}) {
    const st = STAGES[stageId]; if (!st) throw new Error('unknown stage ' + stageId);
    const vt = VINES[o.vine || st.vine];
    const g = {
      stageId, stage: st, vineType: vt,
      vine: Sim.createVine({ freeEnd: vt.freeEnd, absorb: vt.absorb, gamma: vt.gamma }),
      input: Sim.createInput(), rnd: rng(o.seed ?? 20261213),
      t: 0, creatures: [], markers: [], events: [], nextId: 1,
      tribe: 3, knife: true, over: false, budget: o.budget ?? st.budget, snapPause: 0,
      assist: o.assist !== false, stackKills: 0, score: 0, mult: 1,
      stroke: null, strokeIdle: 0, lastMarker: null, hLast: 0,
      stats: { strokes: 0, kills: 0, stack: 0, clean: 0, blind: 0, echo: 0, leaked: 0, saved: 0, lost: 0, lostSnap: 0, woke: 0, snaps: 0, firstSnakeId: null, firstSnakeAt: null, firstSnakeKill: null, firstSnakeLeaked: false },
    };
    g.direct = o.direct === false ? null : st.direct;
    if (o.init !== false) st.init(g);
    return g;
  }

  function spawn(g, type, x, o = {}) {
    const T = TYPES[type], side = o.side ?? T.side;
    const cr = Sim.createCreature(x, side, o.grip ?? T.grip, !!T.friend);
    Object.assign(cr, { id: g.nextId++, type, speed: o.speed ?? T.speed, state: 'ok', landIn: o.drop ? 1.0 : 0, react: 0, hungOnce: false, hangFrom: 0, hangUntil: 0, crouch: 0, crouched: false, awake: 0, born: g.t });
    g.creatures.push(cr); g.events.push({ type: 'spawn', id: cr.id, what: type, x, t: g.t });
    return cr;
  }

  // ---------- 浪头标记：只做运动学追踪，用来画白蛾和认功劳 ----------
  function markerPos(g, m) {              // 返回 { d: 走过的藤长, x: 当前位置, bounces }，走完就返回 null
    const d = g.vine.c * (g.t - m.t);
    if (d < 0) return { d: 0, x: 0, bounces: 0 };
    if (g.vineType.absorb) return d > 1 ? null : { d, x: d, bounces: 0 };
    if (d > 3) return null;
    const k = Math.floor(d), f = d - k;
    return { d, x: k % 2 === 0 ? f : 1 - f, bounces: k };
  }
  function moth(g) {                      // 白蛾：此刻再出手，两浪在它这里相遇。飞在回波将要鼓起的那一侧
    const m = g.lastMarker; if (!m || g.vineType.absorb) return null;
    const d = g.vine.c * (g.t - m.t + MOTH_LEAD); if (d < 0 || d > 2) return null;
    return { x: 1 - d / 2, side: g.vineType.freeEnd ? m.dir : -m.dir, marker: m };
  }
  function addStroke(g, s) {
    if (Math.abs(s.disp) < STROKE_MIN) return;
    g.stats.strokes++;
    const last = g.lastMarker;
    // 上去马上回来 = 一道浪：把回程并进上一下，标记放在两下的正中
    if (last && last.kind === 'step' && s.dir === -last.dir && s.tPeak - last.tPeak < 0.3) {
      const a = Math.abs(s.disp);
      if (a >= 0.5 * last.amp && a <= 1.5 * last.amp) { last.kind = 'pulse'; last.t = (last.tPeak + s.tPeak) / 2; return; }
      // 新的一下明显更大：上一下只是蓄力（先沉到底），让新的一下接管标记
      if (a > 1.5 * last.amp) { last.t = last.tPeak = s.tPeak; last.dir = s.dir; last.amp = a; last.echoed = false; g.events.push({ type: 'stroke', t: g.t, dir: s.dir, amp: a }); return; }
    }
    const m = { id: g.nextId++, t: s.tPeak, tPeak: s.tPeak, dir: s.dir, amp: Math.abs(s.disp), kind: 'step', echoed: false };
    g.markers.push(m); g.lastMarker = m;
    g.events.push({ type: 'stroke', t: g.t, dir: s.dir, amp: m.amp });
  }
  function trackStroke(g, h, dt) {
    const v = (h - g.hLast) / dt; g.hLast = h;
    const s = g.stroke;
    if (Math.abs(v) > STROKE_SPEED) {
      const dir = v > 0 ? 1 : -1;
      if (s && s.dir === dir) { s.disp += v * dt; if (Math.abs(v) > s.vmax) { s.vmax = Math.abs(v); s.tPeak = g.t; } g.strokeIdle = 0; }
      else { if (s) addStroke(g, s); g.stroke = { dir, disp: v * dt, vmax: Math.abs(v), tPeak: g.t }; g.strokeIdle = 0; }
    } else if (s) { g.strokeIdle += dt; if (g.strokeIdle > 0.03) { addStroke(g, s); g.stroke = null; } }
  }

  // ---------- 每个物理步的规则 ----------
  function stepRules(g) {
    const v = g.vine, dt = v.dt; g.t = v.t;
    trackStroke(g, v.hPrev, dt);

    for (let i = g.markers.length - 1; i >= 0; i--) {
      const m = g.markers[i], p = markerPos(g, m);
      if (!p) { g.markers.splice(i, 1); continue; }
      if (!m.echoed && p.d >= 2) { m.echoed = true; g.events.push({ type: 'echo', t: g.t, amp: m.amp }); }
    }

    if (g.snapPause > 0) g.snapPause -= dt; else if (g.direct && !g.over) g.direct(g, dt);

    for (let i = g.creatures.length - 1; i >= 0; i--) {
      const cr = g.creatures[i], T = TYPES[cr.type];
      if (cr.landIn > 0) { cr.landIn -= dt; if (cr.landIn > 0) continue; cr.y = null; g.events.push({ type: 'land', id: cr.id, t: g.t }); }
      if (cr.awake > 0) cr.awake -= dt;
      // 走
      if (T.crouchAt && !cr.crouched && cr.x <= T.crouchAt) { cr.crouched = true; cr.crouch = T.crouchFor; }
      if (cr.crouch > 0) cr.crouch -= dt;
      else cr.x -= (cr.crouched && T.pounce ? T.pounce : cr.speed) * dt;
      // 到站
      if (cr.speed > 0 && cr.x <= HAND_X) { g.creatures.splice(i, 1); arrive(g, cr, T); continue; }
      // 甩
      const widen = T.heavy && g.assist && g.stackKills < 3 ? 2 : 1;
      const over = Sim.updateCreature(cr, v, widen);
      cr.react = Math.max(0, cr.S / cr.grip);
      if (!over && cr.state !== 'hang') continue;
      if (T.sleeper) { if (over && cr.awake <= 0) { cr.awake = 3; g.stats.woke++; g.events.push({ type: 'woke', id: cr.id, t: g.t, x: cr.x }); } continue; }
      if (T.friend) {
        if (cr.state === 'ok' && over && !cr.hungOnce) { cr.state = 'hang'; cr.hungOnce = true; cr.rearm = false; cr.hangFrom = g.t; cr.hangUntil = g.t + 1.2; g.events.push({ type: 'hang', id: cr.id, t: g.t, x: cr.x }); continue; }
        // 把它甩成单手的那道浪（连同它的回波）不会再把它甩落；只有之后新出的浪才会
        const fresh = g.markers.some(m => m.t > cr.hangFrom && near(g, m, cr.x));
        if (cr.state === 'hang') {
          if (cr.S < 0.25 * cr.grip) cr.rearm = true;          // 先等原来那道浪过去，再记新账
          if (g.t >= cr.hangUntil) cr.state = 'ok';
          if (!(cr.rearm && fresh && cr.S > 0.5 * cr.grip)) continue;   // 单手吊着时只抓得住一半
        } else if (cr.hungOnce && !fresh && g.t - cr.hangFrom < 4) continue;
      }
      g.creatures.splice(i, 1); fling(g, cr, T);
    }

    if (v.wear >= g.budget) snap(g);
  }
  function near(g, m, x) { const p = markerPos(g, m); return !!p && Math.abs(p.x - x) <= NEAR; }

  function fling(g, cr, T) {
    // 叠浪：一个去程标记和一个回程标记的相遇点落在它的判定宽度内，而且相遇时刻就在眼前
    const widen = T.heavy && g.assist && g.stackKills < 3 ? 2 : 1, half = 0.025 * widen + NEAR;
    const ps = g.markers.map(m => markerPos(g, m)).filter(Boolean);
    let stack = false;
    for (const a of ps) for (const b of ps) if (a.bounces % 2 === 0 && b.bounces % 2 === 1) {
      const xm = (a.x + b.x) / 2, dtm = (b.x - a.x) / (2 * g.vine.c);
      if (Math.abs(xm - cr.x) <= half && Math.abs(dtm) <= 0.2) stack = true;
    }
    const echo = ps.some(p => p.bounces >= 1 && Math.abs(p.x - cr.x) <= half + 0.1);
    if (T.friend) { g.stats.lost++; g.mult = 1; g.events.push({ type: 'lost', id: cr.id, what: cr.type, x: cr.x, t: g.t, stack, echo }); return; }
    g.stats.kills++; if (stack) { g.stats.stack++; if (T.heavy) g.stackKills++; } if (echo) g.stats.echo++;
    // 重型敌人：最近两秒多只出过两道浪 = 瞄准的两下；更多 = 连甩撞上的
    const recent = g.markers.filter(m => g.t - m.t <= 2.2).length;
    if (T.heavy) { g.stats[recent <= 2 ? 'clean' : 'blind']++; if (g.stage.refill) g.vine.wear = 0; }
    if (cr.id === g.stats.firstSnakeId) g.stats.firstSnakeKill = g.t - g.stats.firstSnakeAt;
    const pts = Math.round(T.score * (stack ? 3 : echo ? 2 : 1) * g.mult); g.score += pts;
    g.events.push({ type: 'fling', id: cr.id, what: cr.type, x: cr.x, side: cr.side, t: g.t, stack, echo, heavy: !!T.heavy, clean: recent <= 2, pts });
  }
  function arrive(g, cr, T) {
    if (T.friend) {
      g.stats.saved++; g.tribe = Math.min(6, g.tribe + (T.worth || 1)); g.mult = Math.min(3, g.mult + 0.25);
      g.events.push({ type: 'saved', id: cr.id, what: cr.type, t: g.t }); return;
    }
    if (g.over) return;
    g.stats.leaked++; if (cr.id === g.stats.firstSnakeId) g.stats.firstSnakeLeaked = true;
    if (!g.stage.lives) { g.events.push({ type: 'leak', id: cr.id, what: cr.type, t: g.t, knife: false }); return; }
    if (g.knife) { g.knife = false; g.events.push({ type: 'leak', id: cr.id, what: cr.type, t: g.t, knife: true }); return; }
    g.tribe = Math.max(0, g.tribe - 1); g.events.push({ type: 'leak', id: cr.id, what: cr.type, t: g.t, knife: false, tribe: g.tribe });
    if (g.tribe <= 0) { g.over = true; g.events.push({ type: 'over', t: g.t }); }
  }
  function snap(g) {                      // 藤断了：对面那截连同上面的一切掉下去
    if (g.over) return;
    const v = g.vine; g.stats.snaps++;
    for (const cr of g.creatures) {
      const T = TYPES[cr.type];
      if (T.friend && !T.sleeper) { g.stats.lostSnap++; g.events.push({ type: 'lost', id: cr.id, what: cr.type, x: cr.x, t: g.t, snap: true }); }
      else if (T.heavy && !g.stage.lives) { g.stats.leaked++; g.events.push({ type: 'leak', id: cr.id, what: cr.type, t: g.t, knife: false, snap: true }); }   // 练习场景：断藤不算把它打掉
    }
    g.creatures = g.creatures.filter(c => TYPES[c.type].sleeper); for (const c of g.creatures) c.y = null;
    g.markers.length = 0; g.lastMarker = null;
    v.u.fill(v.hPrev); if (!v.freeEnd) for (let i = 0; i <= v.M; i++) v.u[i] = v.hPrev * (1 - i / v.M);
    v.vel.fill(0); v.slope = 0; v.wear = 0; g.snapPause = 2; g.mult = 1;
    g.events.push({ type: 'snap', t: g.t });
    if (g.stage.lives) { g.tribe = Math.max(0, g.tribe - 1); if (g.tribe <= 0) { g.over = true; g.events.push({ type: 'over', t: g.t }); } }
  }

  // ---------- 对外 ----------
  function pushPointer(g, tSec, pos) { Sim.pushPointer(g.input, Math.max(tSec, g.input.q.length ? g.input.q[g.input.q.length - 1][0] : g.input.tPrev), pos); }
  function advance(g) { if (g.over) { g.input.q.length = 0; return; } Sim.advance(g.vine, g.input, () => { if (!g.over) stepRules(g); }); }
  function drain(g) { const e = g.events; g.events = []; return e; }

  return { TYPES, VINES, STAGES, HAND_X, MOTH_LEAD, createGame, spawn, pushPointer, advance, drain, moth, markerPos };
});
